import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RunManager } from '../manager.ts';
import type { YouTube } from '../youtube/index.ts';
import {
  cleanNarration,
  estimateWords,
  type Narrator,
  narrationKey,
  type Word,
} from './narration.ts';
import type { ContentProducer, StepContext, StepOutput } from './producer.ts';
import {
  adjustPrompt,
  BOARD_PROMPT,
  BOARD_SYSTEM,
  lookPrompt,
  type Market,
  PAST_SUBJECTS,
  REFERENCE_HOSTS,
  REVIEW_SYSTEM,
  repairPrompt,
  reviewPrompt,
  SCRIPT_SYSTEM,
  scriptPrompt,
  TOPIC_SYSTEM,
  thumbnailPrompt,
  topicPrompt,
} from './prompts.ts';
import { STEP_LABEL, STEP_ROLE } from './roles.ts';
import type { Board, Example, StudioClient, VideoInput } from './studio-client.ts';
import type { ContentCycle, ContentStepKind, ContentTeam, QaReport, Topic } from './types.ts';
import { validateMetadata } from './validate.ts';

type Model = 'opus' | 'sonnet';
/** Reserved before each call; replaced by what Claude Code reports. */
const ESTIMATE: Readonly<Record<Model, number>> = { opus: 0.6, sonnet: 0.25 };
const CALL_MINUTES = 20;
const MAX_REPAIRS = 3;
const MAX_LOOKS = 2;

interface Script {
  narration: string;
  title: string;
  description: string;
  examples: Example[];
  idea: string;
}

export interface StudioProducerDeps {
  /** A lane of its own: a video never waits behind a team task. */
  runs: RunManager;
  studio: StudioClient;
  narrator: Narrator;
  /** Silent draft: a rehearsal, never published. */
  draft: boolean;
  team(): ContentTeam | null;
  /** Titles of the videos already made here. */
  history(): string[];
  /** The channel and the trends, once YouTube is connected. */
  youtube?: YouTube | null;
  /** Tests replace the internet. */
  fetchPage?: (url: string, signal: AbortSignal) => Promise<boolean>;
}

/**
 * Makes a real video (ADR-0025, stage 3). Agents only write text and JSON; code runs in the
 * studio's sandbox and the picture is drawn by the studio's own library. Every product is a
 * file in the cycle's folder, so a restart or an adjustment redoes only what changed.
 */
export class StudioProducer implements ContentProducer {
  private readonly deps: StudioProducerDeps;
  constructor(deps: StudioProducerDeps) {
    this.deps = deps;
  }

  get demo(): boolean {
    return this.deps.draft;
  }

  async unavailable(): Promise<string | null> {
    const missing = this.deps.narrator.unavailable();
    if (missing) return missing;
    return (await this.deps.studio.alive()) ? null : 'o estúdio de vídeo está fora do ar';
  }

  async run(
    step: ContentStepKind,
    cycle: Readonly<ContentCycle>,
    ctx: StepContext,
  ): Promise<StepOutput> {
    switch (step) {
      case 'RESEARCH':
        return this.research(ctx);
      case 'TOPIC':
        return this.topic(cycle, ctx);
      case 'SCRIPT':
        return this.script(cycle, ctx);
      case 'STORYBOARD':
        return this.storyboard(cycle, ctx);
      case 'PRODUCTION':
        return this.production(cycle, ctx);
      case 'THUMBNAIL':
        return this.thumbnail(cycle, ctx);
      case 'RENDER':
        return this.render(cycle, ctx);
      case 'QA':
        return this.review(cycle, ctx);
    }
  }

  // --- Steps --------------------------------------------------------------------------

  private async research(ctx: StepContext): Promise<StepOutput> {
    const { market, titles, note } = await this.market();
    const past = [...new Set([...this.deps.history(), ...titles, ...PAST_SUBJECTS])].slice(0, 120);
    await save(ctx.dir, 'past.json', past);
    await save(ctx.dir, 'market.json', market);
    return { note: `${past.length} assuntos já feitos. ${note}` };
  }

  /** YouTube's numbers help the choice, but a video never waits for them. */
  private async market(): Promise<{ market: Market | null; titles: string[]; note: string }> {
    const { youtube } = this.deps;
    if (!youtube?.account.connected) {
      return { market: null, titles: [], note: 'Sem dados de tendência até conectar o YouTube.' };
    }
    try {
      const { videos, lessons } = await youtube.insights.channel(true);
      const popular = await youtube.insights.trends().catch(() => []);
      const own = videos.slice(0, 30);
      return {
        market: {
          lessons,
          own: own.map(({ title, views, likes, watchedPercent }) => ({
            ...{ title, views, likes },
            watchedPercent: watchedPercent === null ? null : Math.round(watchedPercent),
          })),
          popular: popular.map(({ title, channel, views }) => ({ title, channel, views })),
        },
        titles: videos.map((v) => v.title),
        note: `${videos.length} vídeo(s) do canal e ${popular.length} vídeo(s) populares lidos no YouTube.`,
      };
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      return { market: null, titles: [], note: `Sem dados do YouTube desta vez: ${why}.` };
    }
  }

  private async topic(cycle: Readonly<ContentCycle>, ctx: StepContext): Promise<StepOutput> {
    const past = (await load<string[]>(ctx.dir, 'past.json')) ?? PAST_SUBJECTS;
    const market = await load<Market>(ctx.dir, 'market.json');
    let prompt = topicPrompt(cycle.requestedTopic, past, market);
    if (cycle.topic && cycle.comment) {
      prompt += `\n\nA pauta anterior era "${cycle.topic.title}". O diretor pediu: ${cycle.comment}`;
    }
    for (let attempt = 1; ; attempt++) {
      const raw = await this.ask('TOPIC', ctx, {
        model: 'sonnet',
        system: TOPIC_SYSTEM,
        prompt,
        tools: ['WebSearch'],
      });
      const title = text(raw.title, 120);
      const reason = text(raw.reason, 600);
      const idea = text(raw.idea, 1200);
      const references = await this.references(raw.references, ctx.signal);
      if (title && reason && idea && references.length) {
        await save(ctx.dir, 'idea.json', { idea });
        await this.commentDone(cycle, ctx.dir);
        const topic: Topic = { title, reason, references };
        return { topic, note: `${references.length} referência(s) conferida(s).` };
      }
      if (attempt === 2) throw new Error('a pauta veio sem referência oficial que abra');
      prompt +=
        '\n\nA resposta anterior foi recusada: faltou campo, ou nenhuma referência abriu em um dos sites permitidos. Confira os endereços com a busca.';
    }
  }

  private async script(cycle: Readonly<ContentCycle>, ctx: StepContext): Promise<StepOutput> {
    const { topic } = cycle;
    if (!topic) throw new Error('roteiro sem pauta');
    const idea = (await load<{ idea: string }>(ctx.dir, 'idea.json'))?.idea ?? topic.reason;
    const previous = await load<Script>(ctx.dir, 'script.json');
    const feedback = feedbackOf(cycle);
    let prompt = scriptPrompt(topic, idea);
    // The previous script only matters while the subject is the same.
    if (previous && feedback && previous.idea === idea) {
      prompt += `\n\nVersão anterior:\n${JSON.stringify(previous)}\n\nAjuste pedido, preserve o que estava bom:\n${feedback}`;
    }
    for (let attempt = 1; ; attempt++) {
      const raw = await this.ask('SCRIPT', ctx, { model: 'opus', system: SCRIPT_SYSTEM, prompt });
      const { script, problems } = await this.checkScript(raw, idea, ctx);
      if (script) {
        await save(ctx.dir, 'script.json', script);
        await this.commentDone(cycle, ctx.dir);
        return {
          script: scriptText(script),
          note: `${script.narration.length} caracteres; ${script.examples.length} exemplo(s) executado(s).`,
        };
      }
      if (attempt === 3) throw new Error(`o roteiro não passou: ${problems.join('; ')}`);
      prompt = `${scriptPrompt(topic, idea)}\n\nSua versão anterior:\n${JSON.stringify(raw)}\n\nProblemas encontrados ao conferir e executar:\n${problems.map((p) => `- ${p}`).join('\n')}\nCorrija. Se a saída real contradiz a narração, a narração é que está errada.`;
    }
  }

  private async storyboard(cycle: Readonly<ContentCycle>, ctx: StepContext): Promise<StepOutput> {
    const script = await this.need<Script>(ctx.dir, 'script.json');
    const words = estimateWords(script.narration);
    const old = await load<{ script: string; board: Board }>(ctx.dir, 'board.json');
    const feedback = feedbackOf(cycle);
    let board: Board;
    if (old && feedback && old.script === digest(script)) {
      const patch = await this.ask('STORYBOARD', ctx, {
        model: 'opus',
        system: BOARD_SYSTEM,
        prompt: adjustPrompt(feedback),
        files: await this.boardFiles(script, words, ctx, old.board),
      });
      board = applyPatch(old.board, patch);
    } else {
      board = await this.ask('STORYBOARD', ctx, {
        model: 'opus',
        system: BOARD_SYSTEM,
        prompt: BOARD_PROMPT,
        files: await this.boardFiles(script, words, ctx, null),
      });
    }
    board = await this.repair(
      'STORYBOARD',
      { board, words, examples: script.examples },
      script,
      ctx,
    );
    await save(ctx.dir, 'board.json', { script: digest(script), board });
    await this.commentDone(cycle, ctx.dir);
    return { note: `${count(board.shots)} cenas e ${count(board.actors)} peças, sem problemas.` };
  }

  /** Voice first, then the same checks on the real timing, then eyes on the picture. */
  private async production(cycle: Readonly<ContentCycle>, ctx: StepContext): Promise<StepOutput> {
    const script = await this.need<Script>(ctx.dir, 'script.json');
    const saved = await this.need<{ script: string; board: Board }>(ctx.dir, 'board.json');
    const words = await this.voice(script, ctx);
    const { examples } = script;
    let board = await this.repair(
      'PRODUCTION',
      { board: saved.board, words, examples },
      script,
      ctx,
    );
    const sheet = join(ctx.dir, 'sheet.jpg');
    let times = await this.deps.studio.stills({ board, words, examples }, sheet, ctx.signal);
    const changes: string[] = [];
    const wish = await this.freshComment(cycle, ctx.dir);
    for (let look = 0; look < MAX_LOOKS; look++) {
      const seen = await this.ask('PRODUCTION', ctx, {
        model: 'opus',
        system: BOARD_SYSTEM,
        prompt: lookPrompt(times, look === 0 ? wish : null),
        files: await this.boardFiles(script, words, ctx, board),
        images: { 'folha.jpg': sheet },
      });
      if (seen.ok === true) break;
      changes.push(text(seen.why, 300) ?? 'ajustes de imagem');
      board = applyPatch(board, seen);
      board = await this.repair('PRODUCTION', { board, words, examples }, script, ctx);
      times = await this.deps.studio.stills({ board, words, examples }, sheet, ctx.signal);
    }
    await save(ctx.dir, 'board.json', { script: digest(script), board });
    await save(ctx.dir, 'scene.json', { board, words, times });
    await this.commentDone(cycle, ctx.dir);
    return {
      note: changes.length
        ? `Corrigido ao olhar os quadros: ${changes.join(' / ')}`
        : 'Quadros OK.',
    };
  }

  /** The cover is a frame of the video plus a phrase; AI only when the director asks a change. */
  private async thumbnail(cycle: Readonly<ContentCycle>, ctx: StepContext): Promise<StepOutput> {
    const scene = await this.need<{ board: Board; words: Word[]; times: number[] }>(
      ctx.dir,
      'scene.json',
    );
    const wish = await this.freshComment(cycle, ctx.dir);
    if (wish) {
      const script = await this.need<Script>(ctx.dir, 'script.json');
      const raw = await this.ask('THUMBNAIL', ctx, {
        model: 'sonnet',
        system: BOARD_SYSTEM,
        prompt: thumbnailPrompt(scene.times, wish),
        files: await this.boardFiles(script, scene.words, ctx, scene.board),
        images: { 'folha.jpg': join(ctx.dir, 'sheet.jpg') },
      });
      const board = { ...scene.board, thumbnail: raw.thumbnail };
      const input = { board, words: scene.words, examples: script.examples };
      const problems = await this.deps.studio.check(input, ctx.signal);
      if (problems.length) throw new Error(`a thumbnail não passou: ${problems.join('; ')}`);
      await save(ctx.dir, 'scene.json', { ...scene, board });
      await save(ctx.dir, 'board.json', { script: digest(script), board });
      await this.commentDone(cycle, ctx.dir);
      scene.board = board;
    }
    const t = scene.board.thumbnail as { text?: string } | undefined;
    return { note: `Quadro mais forte do vídeo com a frase "${t?.text ?? ''}".` };
  }

  private async render(cycle: Readonly<ContentCycle>, ctx: StepContext): Promise<StepOutput> {
    const script = await this.need<Script>(ctx.dir, 'script.json');
    const { board, words } = await this.need<{ board: Board; words: Word[] }>(
      ctx.dir,
      'scene.json',
    );
    const n = (cycle.video?.version ?? 0) + 1;
    const [videoFile, thumbnailFile] = [`video-${n}.mp4`, `thumbnail-${n}.jpg`];
    const audio = this.deps.draft ? null : await readFile(this.voiceFile(ctx.dir, script));
    const made = await this.deps.studio.video(
      { board, words, examples: script.examples },
      audio,
      { video: join(ctx.dir, videoFile), thumbnail: join(ctx.dir, thumbnailFile) },
      ctx.signal,
    );
    await save(ctx.dir, 'checks.json', made.checks);
    return {
      note: `Renderizado em ${Math.round(made.ms / 1000)} s.`,
      video: {
        videoFile,
        thumbnailFile,
        title: script.title,
        description: script.description,
        durationSeconds: Math.round(made.seconds * 10) / 10,
      },
    };
  }

  private async review(cycle: Readonly<ContentCycle>, ctx: StepContext): Promise<StepOutput> {
    const checks = await this.need<QaReport['checks']>(ctx.dir, 'checks.json');
    // A broken file is not worth an AI call: the pictures have to be redone anyway.
    if (checks.some((c) => !c.ok)) {
      return { qa: { passed: false, checks }, redoFrom: 'STORYBOARD' };
    }
    const script = await this.need<Script>(ctx.dir, 'script.json');
    const { times } = await this.need<{ times: number[] }>(ctx.dir, 'scene.json');
    const raw = await this.ask('QA', ctx, {
      model: 'sonnet',
      system: REVIEW_SYSTEM,
      prompt: reviewPrompt(times),
      files: { 'roteiro.json': JSON.stringify({ ...script, topic: cycle.topic }, null, 1) },
      images: { 'folha.jpg': join(ctx.dir, 'sheet.jpg') },
    });
    if (typeof raw.approved !== 'boolean') throw new Error('a revisão veio sem decisão');
    const problems = (Array.isArray(raw.problems) ? raw.problems : [])
      .map((p: Record<string, unknown> | null) => ({
        script: p?.where === 'ROTEIRO',
        text: text(p?.text, 500),
      }))
      .filter((p): p is { script: boolean; text: string } => p.text !== null)
      .slice(0, 8);
    const passed = raw.approved && problems.length === 0;
    const summary = text(raw.summary, 400) ?? '';
    const editorial = passed
      ? [{ name: 'Conteúdo', ok: true, detail: summary }]
      : problems.length
        ? problems.map((p) => ({
            name: p.script ? 'Roteiro' : 'Imagem',
            ok: raw.approved === true,
            detail: p.text,
          }))
        : [{ name: 'Conteúdo', ok: false, detail: summary || 'reprovado sem motivo' }];
    return {
      // Approved with remarks still passes: the director reads them before deciding.
      qa: { passed: raw.approved, checks: [...checks, ...editorial] },
      redoFrom: problems.some((p) => p.script) ? 'SCRIPT' : 'STORYBOARD',
    };
  }

  // --- Pieces -------------------------------------------------------------------------

  private voiceFile(dir: string, script: Script): string {
    return join(dir, `voice-${narrationKey(this.deps.narrator, script.narration)}.mp3`);
  }

  /** The same text is never paid for twice. */
  private async voice(script: Script, ctx: StepContext): Promise<Word[]> {
    const { narrator } = this.deps;
    const name = `words-${narrationKey(narrator, script.narration)}.json`;
    const done = await load<Word[]>(ctx.dir, name);
    if (done) return done;
    await ctx.reserve({ voiceChars: narrator.cost(script.narration) });
    const { words, audio, credits } = await narrator.narrate(script.narration, ctx.signal);
    if (credits) await ctx.adjust({ voiceCredits: credits });
    if (audio) await writeFile(this.voiceFile(ctx.dir, script), audio);
    // Last: its presence means the audio is there too.
    await save(ctx.dir, name, words);
    return words;
  }

  private async checkScript(raw: Record<string, unknown>, idea: string, ctx: StepContext) {
    const problems: string[] = [];
    const narration = cleanNarration(typeof raw.narration === 'string' ? raw.narration : '');
    if (narration.length < 450 || narration.length > 950) {
      problems.push(`a narração tem ${narration.length} caracteres (peça: 550 a 850)`);
    }
    if (/[()[\]{}<>*_`#"“”=]|https?:/.test(narration)) {
      problems.push('a narração tem símbolos que a voz não lê bem; escreva como se fala');
    }
    if (narration.split(' ').some((w) => w.length > 40)) problems.push('há uma palavra gigante');
    const meta = validateMetadata({ title: raw.title, description: raw.description });
    if (!meta.ok) problems.push(`título ou descrição: ${meta.error}`);
    const list = Array.isArray(raw.examples) ? raw.examples : [];
    const wanted = list.filter(
      (e: Record<string, unknown> | null): e is { id: string; code: string; expected: string } =>
        typeof e?.id === 'string' && typeof e.code === 'string' && typeof e.expected === 'string',
    );
    if (wanted.length !== list.length || list.length > 3) problems.push('exemplos inválidos');
    if (new Set(wanted.map((e) => e.id)).size !== wanted.length) problems.push('ids repetidos');
    const examples: Example[] = [];
    if (wanted.length && problems.length === 0) {
      const results = await this.deps.studio.runExamples(
        wanted.map((e) => e.code),
        ctx.signal,
      );
      wanted.forEach((e, i) => {
        const r = results[i];
        const output = r?.output.trimEnd() ?? '';
        if (!r || r.error) problems.push(`exemplo ${e.id}: ${r?.error ?? 'não rodou'}`);
        else if (output === '') problems.push(`exemplo ${e.id}: não imprimiu nada`);
        else if (same(output) !== same(e.expected)) {
          problems.push(`exemplo ${e.id}: você esperava "${e.expected}", mas imprime "${output}"`);
        }
        examples.push({ id: e.id, code: e.code, output });
      });
    }
    if (problems.length || !meta.ok) return { script: null, problems };
    return { script: { narration, ...meta.value, examples, idea } satisfies Script, problems };
  }

  private async references(raw: unknown, signal: AbortSignal): Promise<Topic['references']> {
    const out: Topic['references'] = [];
    for (const r of Array.isArray(raw) ? raw.slice(0, 5) : []) {
      const title = text(r?.title, 200);
      const url = officialUrl(r?.url);
      if (!title || !url || out.length === 3) continue;
      if (await (this.deps.fetchPage ?? pageOpens)(url, signal)) out.push({ title, url });
    }
    return out;
  }

  private async boardFiles(
    script: Script,
    words: readonly Word[],
    ctx: StepContext,
    board: Board | null,
  ): Promise<Record<string, string>> {
    const { guide, sample } = await this.deps.studio.guide(ctx.signal);
    const { idea, title, narration, examples } = script;
    return {
      'formato.md': guide,
      'palavras.txt': words.map((w, i) => `${i}\t${w.start.toFixed(2)}s\t${w.text}`).join('\n'),
      'roteiro.json': JSON.stringify({ title, idea, narration, examples }, null, 1),
      ...(board
        ? { 'video.json': pretty(board) }
        : {
            'exemplo.json': `${JSON.stringify(sample.narration)}\n${pretty(sample.board as Board)}`,
          }),
    };
  }

  /**
   * The director's comment belongs to the first step redone after it; later steps of the same
   * round must not apply it again.
   */
  private async freshComment(cycle: Readonly<ContentCycle>, dir: string): Promise<string | null> {
    if (!cycle.comment) return null;
    const done = await load<{ key: string }>(dir, 'comment.json');
    return done?.key === commentKey(cycle) ? null : cycle.comment;
  }

  private commentDone(cycle: Readonly<ContentCycle>, dir: string): Promise<void> {
    return save(dir, 'comment.json', { key: commentKey(cycle) });
  }

  /** Sends the checker's complaints back until the board is clean. */
  private async repair(
    step: ContentStepKind,
    input: VideoInput,
    script: Script,
    ctx: StepContext,
  ): Promise<Board> {
    let { board } = input;
    for (let attempt = 0; ; attempt++) {
      const problems = await this.deps.studio.check({ ...input, board }, ctx.signal);
      if (problems.length === 0) return board;
      if (attempt === MAX_REPAIRS) {
        throw new Error(
          `o storyboard não passou na conferência: ${problems.slice(0, 4).join('; ')}`,
        );
      }
      const patch = await this.ask(step, ctx, {
        model: 'opus',
        system: BOARD_SYSTEM,
        prompt: repairPrompt(problems),
        files: await this.boardFiles(script, input.words, ctx, board),
      });
      board = applyPatch(board, patch);
    }
  }

  private async need<T>(dir: string, name: string): Promise<T> {
    const v = await load<T>(dir, name);
    if (v === null) throw new Error(`falta o arquivo ${name}; peça ajuste desde o roteiro`);
    return v;
  }

  /** One agent call: reserved before, accounted after, stopped with the cycle. */
  private async ask(
    step: ContentStepKind,
    ctx: StepContext,
    job: {
      model: Model;
      system: string;
      prompt: string;
      tools?: string[];
      files?: Record<string, string>;
      images?: Record<string, string>;
    },
  ): Promise<Record<string, unknown>> {
    const role = STEP_ROLE[step];
    const who = this.deps.team()?.[role];
    if (!who) throw new Error('falta a equipe do 3º andar');
    const estimate = ESTIMATE[job.model];
    await ctx.reserve({ aiCalls: 1, costUsd: estimate });
    const { runs } = this.deps;
    const run = await runs.submit({
      floorId: 'floor.3',
      repository: null,
      employeeId: who.employeeId,
      agentName: who.agentName,
      role,
      label: STEP_LABEL[step],
      systemPrompt: job.system,
      prompt: job.prompt,
      allowedTools: job.tools ?? (job.files ? ['Read'] : []),
      model: job.model,
      push: false,
      timeoutMinutes: CALL_MINUTES,
      ...(job.files ? { files: job.files } : {}),
      ...(job.images ? { images: job.images } : {}),
    });
    const stop = () => void runs.cancel(run.id);
    ctx.signal.addEventListener('abort', stop, { once: true });
    if (ctx.signal.aborted) stop();
    const done = await runs.waitFinal(run.id);
    ctx.signal.removeEventListener('abort', stop);
    // A run that reported no cost keeps the estimate: never undercount.
    const cost = done?.result?.costUsd;
    if (typeof cost === 'number') await ctx.adjust({ costUsd: cost - estimate });
    ctx.signal.throwIfAborted();
    if (done?.status !== 'SUCCEEDED') {
      throw new Error(done?.error ?? `${who.agentName} não terminou`);
    }
    return parseAnswer(done.result?.summary ?? '');
  }
}

// --- Helpers --------------------------------------------------------------------------

const commentKey = (c: Readonly<ContentCycle>) => `${c.video?.version ?? 0}:${c.comment}`;

const save = (dir: string, name: string, value: unknown) =>
  writeFile(join(dir, name), JSON.stringify(value));

async function load<T>(dir: string, name: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(join(dir, name), 'utf8')) as T;
  } catch {
    return null;
  }
}

const text = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : null;
const count = (v: unknown) => (Array.isArray(v) ? v.length : 0);
const same = (s: string) =>
  s
    .trimEnd()
    .split('\n')
    .map((l) => l.trimEnd())
    .join('\n');
const digest = (s: Script) => createHash('sha256').update(JSON.stringify(s)).digest('hex');

/** One actor per line: easy to read and to change, still small. */
const pretty = (b: Board) =>
  `{\n${Object.entries(b)
    .map(([k, v]) =>
      Array.isArray(v)
        ? `${JSON.stringify(k)}: [\n${v.map((x) => JSON.stringify(x)).join(',\n')}\n]`
        : `${JSON.stringify(k)}: ${JSON.stringify(v)}`,
    )
    .join(',\n')}\n}`;

const scriptText = (s: Script) =>
  [s.narration, ...s.examples.map((e) => `Exemplo ${e.id}:\n${e.code}\n→ ${e.output}`)].join(
    '\n\n',
  );

/** What the last review or the director asked for; null on a first pass. */
export function feedbackOf(cycle: Readonly<ContentCycle>): string | null {
  const failed = cycle.qa?.checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`) ?? [];
  const all = [...(cycle.comment ? [`O diretor pediu: ${cycle.comment}`] : []), ...failed];
  return all.length ? all.map((t) => `- ${t}`).join('\n') : null;
}

/** The last JSON object of an answer, fenced or not. */
export function parseAnswer(answer: string): Record<string, unknown> {
  const fenced = [...answer.matchAll(/```(?:json)?\s*\n([\s\S]*?)\n\s*```/g)].map(
    (m) => m[1] ?? '',
  );
  const bare = answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1);
  for (const candidate of [...fenced.reverse(), bare]) {
    try {
      const v: unknown = JSON.parse(candidate);
      if (typeof v === 'object' && v !== null && !Array.isArray(v)) return v as never;
    } catch {
      // Try the next one.
    }
  }
  throw new Error('a resposta do agente não veio em JSON');
}

/** Merges an agent's changes into a board. The studio validates the result, not this. */
export function applyPatch(board: Board, patch: Record<string, unknown>): Board {
  const out: Board = { ...board };
  for (const key of ['shots', 'camera', 'sounds', 'brandAt', 'thumbnail']) {
    if (patch[key] !== undefined) out[key] = patch[key];
  }
  const idOf = (a: unknown) => (a as { id?: unknown } | null)?.id;
  const actors = new Map(
    (Array.isArray(board.actors) ? board.actors : []).map((a) => [idOf(a), a]),
  );
  for (const a of Array.isArray(patch.actors) ? patch.actors : []) actors.set(idOf(a), a);
  for (const id of Array.isArray(patch.remove) ? patch.remove : []) actors.delete(id);
  const order = Array.isArray(patch.order) ? patch.order : [];
  const rank = (a: unknown) => {
    const i = order.indexOf(idOf(a));
    return i < 0 ? order.length : i;
  };
  out.actors = order.length
    ? [...actors.values()].sort((a, b) => rank(a) - rank(b))
    : [...actors.values()];
  return out;
}

/** An https page of the official documentation, or null. */
export function officialUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const u = new URL(raw);
    const ok =
      u.protocol === 'https:' &&
      u.port === '' &&
      u.username === '' &&
      u.pathname.length > 1 &&
      REFERENCE_HOSTS.includes(u.hostname);
    return ok ? u.href : null;
  } catch {
    return null;
  }
}

async function pageOpens(url: string, signal: AbortSignal): Promise<boolean> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    });
    await res.body?.cancel();
    return res.ok && officialUrl(res.url) !== null;
  } catch {
    signal.throwIfAborted();
    return false;
  }
}
