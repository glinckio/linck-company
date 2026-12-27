import { existsSync, mkdtempSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseSubscription, VoiceAccount } from '../src/content/credits.ts';
import { ContentManager } from '../src/content/manager.ts';
import {
  alignWords,
  ElevenLabsNarrator,
  estimateWords,
  type Narrator,
  SilentNarrator,
} from '../src/content/narration.ts';
import { CONTENT_ROLES } from '../src/content/roles.ts';
import { StudioClient } from '../src/content/studio-client.ts';
import {
  applyPatch,
  officialUrl,
  parseAnswer,
  StudioProducer,
} from '../src/content/studio-producer.ts';
import type { ContentCycle, ContentTeam } from '../src/content/types.ts';
import type { EngineJob } from '../src/engine/engine.ts';
import { FAKE_COST_USD, FakeEngine } from '../src/engine/fake.ts';
import { RunManager } from '../src/manager.ts';
import { RunStore } from '../src/store.ts';
import { testConfig } from './helpers.ts';

const team: ContentTeam = Object.fromEntries(
  CONTENT_ROLES.map((r, i) => [r, { employeeId: `emp_${i + 20}`, agentName: `Pessoa ${i}` }]),
);
const NARRATION = `${'Uma frase curta que explica a ideia. '.repeat(14)}Segue pra mais.`;
const TOPIC = {
  title: 'Assunto',
  reason: 'Motivo',
  idea: 'Ideia',
  references: [
    { title: 'MDN', url: 'https://developer.mozilla.org/docs/Web/JavaScript' },
    { title: 'Blog', url: 'https://blog.example.com/x' },
  ],
};
const SCRIPT = {
  narration: NARRATION,
  title: 'Título',
  description: 'Descrição\n\n#js',
  examples: [{ id: 'e', code: "console.log('ok')", expected: 'ok' }],
};
const BOARD = { shots: [], actors: [{ id: 'a' }], brandAt: 1, thumbnail: { at: 0, text: 'x' } };

const servers: Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});
const listen = async (server: Server) => {
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

/** A stand-in for `apps/studio`: the same routes, no drawing. */
async function fakeStudio(opts: { problems?: string[][]; output?: string; hang?: boolean } = {}) {
  const calls: Array<{ key: string; body: Record<string, unknown> }> = [];
  const problems = [...(opts.problems ?? [])];
  const url = await listen(
    createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const key = `${req.method} ${req.url}`;
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
        calls.push({ key, body });
        const json = (v: unknown) => res.end(JSON.stringify(v));
        const job = {
          id: 'j',
          status: opts.hang && req.method === 'GET' ? 'RUNNING' : 'DONE',
          error: null,
          times: [0, 1],
          seconds: 30,
          checks: [{ name: 'Formato', ok: true, detail: '1080x1920' }],
          ms: 10,
        };
        if (key === 'GET /guide')
          json({ guide: 'regras', sample: { narration: 'n', board: BOARD } });
        else if (key === 'POST /examples') {
          json({
            results: body.examples.map(() => ({ output: opts.output ?? 'ok', error: null })),
          });
        } else if (key === 'POST /check') json({ problems: problems.shift() ?? [] });
        else if (/\/(sheet|video|thumbnail)$/.test(req.url ?? '')) res.end(`bytes ${req.url}`);
        else json(key === 'GET /health' ? { ok: true } : job);
      });
    }),
  );
  return { url, calls, of: (key: string) => calls.filter((c) => c.key === key) };
}

const kindOf = (job: EngineJob) => {
  const p = job.prompt;
  if (p.includes('próximo Short') || p.includes('O diretor pediu este assunto')) return 'topic';
  if (p.startsWith('Escreva o roteiro')) return 'script';
  if (p.includes('encontrou estes problemas')) return 'repair';
  if (p.includes('Este ajuste foi pedido')) return 'adjust';
  if (p.includes('outra thumbnail')) return 'thumb';
  if (p.includes('Leia folha.jpg: são quadros')) return 'look';
  if (p.includes('Reprove só')) return 'review';
  return 'board';
};
type Kind = ReturnType<typeof kindOf>;

async function setup(
  opts: {
    studio?: Parameters<typeof fakeStudio>[0];
    answers?: Partial<Record<Kind, (n: number, job: EngineJob) => unknown>>;
    narrator?: Narrator;
    draft?: boolean;
  } = {},
) {
  const root = mkdtempSync(join(tmpdir(), 'studio-test-'));
  const config = testConfig({ root, bare: '', baseUrl: 'file:///none', dataDir: join(root, 'd') });
  const store = new RunStore(config.dataDir);
  await store.load();
  const asked: Kind[] = [];
  const seen: Record<string, string[]> = {};
  const defaults: Record<Kind, unknown> = {
    topic: TOPIC,
    script: SCRIPT,
    board: BOARD,
    repair: { actors: [{ id: 'fixed' }] },
    adjust: { actors: [{ id: 'adjusted' }] },
    look: { ok: true },
    thumb: { thumbnail: { at: 1, text: 'nova' } },
    review: { approved: true, summary: 'Bom', problems: [] },
  };
  const engine = new FakeEngine({
    summary: (job) => {
      const kind = kindOf(job);
      asked.push(kind);
      const n = asked.filter((k) => k === kind).length;
      seen[kind] = [...(seen[kind] ?? []), job.prompt];
      if (kind === 'look') expect(existsSync(join(job.cwd, 'folha.jpg'))).toBe(true);
      const answer = opts.answers?.[kind]?.(n, job) ?? defaults[kind];
      return `Pronto.\n\`\`\`json\n${JSON.stringify(answer)}\n\`\`\``;
    },
  });
  const studio = await fakeStudio(opts.studio);
  const producer = new StudioProducer({
    runs: new RunManager({ ...config, maxConcurrent: 1 }, store, engine),
    studio: new StudioClient(studio.url, 5),
    narrator: opts.narrator ?? new SilentNarrator(),
    draft: opts.draft ?? true,
    team: () => manager.settings().team,
    history: () => ['Vídeo antigo'],
    fetchPage: async () => true,
  });
  const manager: ContentManager = new ContentManager(config.dataDir, producer);
  await manager.load();
  return { manager, store, asked, seen, studio, engine, dir: config.dataDir };
}

const voice = (): Narrator & { said: string[] } => {
  const said: string[] = [];
  return {
    id: 'v',
    said,
    unavailable: () => null,
    cost: (t) => t.length,
    narrate: async (t) => {
      said.push(t);
      return { words: estimateWords(t), audio: Buffer.from('mp3'), credits: 400 };
    },
  };
};

describe('studio producer', () => {
  it('makes a video with few calls, on the 3rd floor, and accounts the real cost', async () => {
    const s = await setup();
    const c = await s.manager.start(team, null);
    await s.manager.idle();
    expect(c.error).toBeNull();
    expect(c.status).toBe('AWAITING_APPROVAL');
    expect(s.asked).toEqual(['topic', 'script', 'board', 'look', 'review']);
    expect(c.topic?.references).toEqual([TOPIC.references[0]]); // only official pages
    expect(c.usage).toMatchObject({ aiCalls: 5, voiceChars: 0 });
    expect(c.usage.costUsd).toBeCloseTo(5 * FAKE_COST_USD);
    expect(s.store.list().every((r) => r.request.floorId === 'floor.3')).toBe(true);
    expect(s.seen.topic?.[0]).toContain('Vídeo antigo');
    // Silent draft: a rehearsal that ends at the approval.
    expect(s.studio.of('POST /videos')[0]?.body.voice).toBeNull();
    expect((await s.manager.approve(c.id, c.hash ?? '')).status).toBe('COMPLETED');
  });

  it('no agent gets a tool that runs or changes anything', async () => {
    const s = await setup();
    await s.manager.start(team, null);
    await s.manager.idle();
    const tools = new Set(s.engine.jobs.flatMap((j) => j.allowedTools));
    expect([...tools].sort()).toEqual(['Read', 'WebSearch']);
    // Who reads the web has no file access.
    const web = s.engine.jobs.filter((j) => j.allowedTools.includes('WebSearch'));
    expect(web.every((j) => j.allowedTools.length === 1)).toBe(true);
  });

  it('sends the script back when the code prints something else', async () => {
    const s = await setup({
      studio: { output: 'outra coisa' },
      answers: {
        script: (n) =>
          n === 1
            ? SCRIPT
            : { ...SCRIPT, examples: [{ ...SCRIPT.examples[0], expected: 'outra coisa' }] },
      },
    });
    const c = await s.manager.start(team, null);
    await s.manager.idle();
    expect(c.status).toBe('AWAITING_APPROVAL');
    expect(s.seen.script?.[1]).toContain('imprime "outra coisa"');
  });

  it('repairs the board, and gives up instead of looping', async () => {
    const ok = await setup({ studio: { problems: [['tela vazia'], []] } });
    await ok.manager.start(team, null);
    await ok.manager.idle();
    expect(ok.asked).toEqual(['topic', 'script', 'board', 'repair', 'look', 'review']);
    const sent = ok.studio.of('POST /videos')[0]?.body.board as typeof BOARD;
    expect(sent.actors.map((a) => a.id)).toEqual(['a', 'fixed']);

    const bad = await setup({ studio: { problems: Array(20).fill(['tela vazia']) } });
    const c = await bad.manager.start(team, null);
    await bad.manager.idle();
    expect(c.status).toBe('FAILED');
    expect(c.error).toContain('tela vazia');
    expect(bad.asked.filter((k) => k === 'repair')).toHaveLength(3);
  });

  it('pays for the voice once per text, even after an adjustment', async () => {
    const narrator = voice();
    const s = await setup({ narrator, draft: false });
    const c = await s.manager.start(team, null);
    await s.manager.idle();
    expect(c.usage.voiceChars).toBe(NARRATION.length);
    expect(c.usage.voiceCredits).toBe(400);
    expect(s.studio.of('POST /videos')[0]?.body.voice).toBe(Buffer.from('mp3').toString('base64'));
    await s.manager.revise(c.id, 'maior', 'STORYBOARD');
    await s.manager.idle();
    expect(c.status).toBe('AWAITING_APPROVAL');
    expect(s.asked.filter((k) => k === 'adjust')).toHaveLength(1);
    expect(s.seen.adjust?.[0]).toContain('maior');
    expect(narrator.said).toHaveLength(1);
    expect(
      (await readdir(join(s.dir, 'content-files', c.id))).filter((f) => f.endsWith('.mp4')),
    ).toEqual(['video-2.mp4']);
    expect((await s.manager.approve(c.id, c.hash ?? '')).status).toBe('APPROVED');
  });

  it('the comment reaches the step it was made for, once', async () => {
    const s = await setup();
    const c = await s.manager.start(team, null);
    await s.manager.idle();
    await s.manager.revise(c.id, 'mais contraste', 'PRODUCTION');
    await s.manager.idle();
    expect(s.seen.look?.[1]).toContain('mais contraste');
    expect(s.seen.thumb).toBeUndefined();
    await s.manager.revise(c.id, 'outra frase', 'THUMBNAIL');
    await s.manager.idle();
    expect(s.seen.thumb).toHaveLength(1);
    expect(s.asked.filter((k) => k === 'look')).toHaveLength(2);
    const last = s.studio.of('POST /videos').at(-1)?.body.board as typeof BOARD;
    expect(last.thumbnail).toEqual({ at: 1, text: 'nova' });
  });

  it('stops at the voice limit before spending', async () => {
    const narrator = voice();
    const s = await setup({ narrator, draft: false });
    const limits = { ...s.manager.settings().limits, voiceChars: 100 };
    await s.manager.updateSettings({ limits });
    const c = await s.manager.start(team, null);
    await s.manager.idle();
    expect(c.status).toBe('BLOCKED');
    expect(narrator.said).toHaveLength(0);
  });

  it('a wrong script goes back to the writer', async () => {
    const s = await setup({
      answers: {
        review: (n) =>
          n === 1
            ? {
                approved: false,
                summary: '',
                problems: [{ where: 'ROTEIRO', text: 'fato errado' }],
              }
            : undefined,
      },
    });
    const c = await s.manager.start(team, null);
    await s.manager.idle();
    expect(c.status).toBe('AWAITING_APPROVAL');
    expect(c.usage.corrections).toBe(1);
    expect(s.seen.script?.[1]).toContain('fato errado');
  });

  it('pausing during a render stops the studio', async () => {
    const s = await setup({ studio: { hang: true } });
    const c = await s.manager.start(team, null);
    for (let i = 0; i < 400 && !s.studio.of('POST /stills').length; i++) {
      await new Promise((r) => setTimeout(r, 5));
    }
    await s.manager.pause(c.id);
    for (let i = 0; i < 100 && !s.studio.of('DELETE /jobs/j').length; i++) {
      await new Promise((r) => setTimeout(r, 5));
    }
    expect(s.studio.of('DELETE /jobs/j')).toHaveLength(1);
    expect(c.status).toBe('PAUSED');
  });

  it('needs the studio, the key and the voice', async () => {
    const make = (narrator: Narrator, url: string) =>
      new StudioProducer({ narrator, studio: new StudioClient(url), draft: false } as never);
    const eleven = (apiKey: string | null, voiceId: string | null) =>
      new ElevenLabsNarrator({ apiKey, apiUrl: 'http://127.0.0.1:1', voiceId, model: 'm' });
    const off = 'http://127.0.0.1:1';
    expect(await make(eleven(null, 'v'), off).unavailable()).toContain('ELEVENLABS_API_KEY');
    expect(await make(eleven('k', null), off).unavailable()).toContain('ELEVENLABS_VOICE_CHANNEL');
    expect(await make(eleven('k', 'v'), off).unavailable()).toContain('fora do ar');
  });
});

describe('narration', () => {
  const timed = (text: string) => ({
    characters: [...text],
    character_start_times_seconds: [...text].map((_, i) => i / 10),
    character_end_times_seconds: [...text].map((_, i) => (i + 1) / 10),
  });

  it('turns character times into words and refuses another text', () => {
    expect(alignWords('Oi, você.', timed('Oi, você.'))).toEqual([
      { text: 'Oi,', start: 0, end: 0.3 },
      { text: 'você.', start: 0.4, end: 0.9 },
    ]);
    expect(alignWords('Oi', timed('Tchau'))).toBeNull();
    expect(alignWords('Oi', null)).toBeNull();
  });

  it('estimates in order, about the pace of the channel', () => {
    const w = estimateWords(NARRATION);
    expect(w.every((x, i) => x.start >= (w[i - 1]?.end ?? 0))).toBe(true);
    const perSecond = NARRATION.length / (w.at(-1)?.end ?? 1);
    expect(perSecond).toBeGreaterThan(12);
    expect(perSecond).toBeLessThan(20);
  });

  it('asks ElevenLabs for the voice with timings', async () => {
    let got: { url?: string | undefined; body?: Record<string, unknown> } = {};
    const apiUrl = await listen(
      createServer(async (req, res) => {
        let raw = '';
        for await (const c of req) raw += c;
        got = { url: req.url, body: JSON.parse(raw) };
        res.setHeader('character-cost', '5');
        res.end(
          JSON.stringify({
            audio_base64: Buffer.from('som').toString('base64'),
            alignment: timed('Oi, você.'),
          }),
        );
      }),
    );
    const n = new ElevenLabsNarrator({
      apiKey: 'k',
      apiUrl,
      voiceId: 'voz',
      model: 'eleven_multilingual_v2',
    });
    const r = await n.narrate('Oi, você.', new AbortController().signal);
    expect(r.audio?.toString()).toBe('som');
    expect(r.words).toHaveLength(2);
    expect(r.credits).toBe(5);
    expect(got.url).toContain('/v1/text-to-speech/voz/with-timestamps');
    expect(got.body).toEqual({ text: 'Oi, você.', model_id: 'eleven_multilingual_v2' });
  });
});

describe('voice credits', () => {
  const plan = {
    tier: 'starter',
    status: 'active',
    character_count: 28_000,
    character_limit: 30_000,
    max_credit_limit_extension: 0,
    next_character_count_reset_unix: 1_800_000_000,
    currency: 'usd',
    billing_period: 'monthly_period',
    character_refresh_period: 'monthly_period',
    next_invoice: { subtotal_cents: 600 },
  };
  const paid = (voiceCredits?: number) => ({ usage: { voiceCredits } }) as unknown as ContentCycle;

  it('says how many videos the balance pays for, from what they really cost', async () => {
    let calls = 0;
    let now = 1_000_000;
    const url = await listen(
      createServer((_req, res) => {
        calls += 1;
        res.end(JSON.stringify(plan));
      }),
    );
    const account = new VoiceAccount('k', url, () => now);
    expect(account.view([]).credits).toBeNull();
    await account.refresh();
    await account.refresh();
    expect(calls).toBe(1); // cached
    expect(account.view([])).toMatchObject({
      credits: { remaining: 2000, canExceed: false },
      perVideo: { credits: 350, measured: false },
      videosLeft: 5,
      low: false,
    });
    const real = account.view([paid(), paid(400), paid(200)]);
    expect(real.perVideo).toMatchObject({ credits: 300, measured: true });
    expect(real.perVideo.price?.amount).toBeCloseTo(0.06);
    expect(real).toMatchObject({ videosLeft: 6, low: false });
    account.expire();
    await account.refresh();
    now += 11 * 60_000;
    await account.refresh();
    expect(calls).toBe(3);
  });

  it('explains a key that cannot read the balance, and prices nothing it does not know', async () => {
    const url = await listen(
      createServer((_req, res) => {
        res.statusCode = 401;
        res.end('{}');
      }),
    );
    const account = new VoiceAccount('k', url);
    await account.refresh();
    expect(account.view([])).toMatchObject({ credits: null, videosLeft: null, low: false });
    expect(account.view([]).error).toContain('permissão');
    expect(parseSubscription({ ...plan, billing_period: 'annual_period' })?.unitPrice).toBeNull();
    expect(parseSubscription({ tier: 'x' })).toBeNull();
  });
});

describe('answers', () => {
  it('reads the last JSON block, or bare JSON', () => {
    expect(parseAnswer('x\n```json\n{"a":1}\n```\ny\n```json\n{"a":2}\n```')).toEqual({ a: 2 });
    expect(parseAnswer('aqui: {"a":3} fim')).toEqual({ a: 3 });
    expect(() => parseAnswer('nada')).toThrow(/JSON/);
  });

  it('merges changes by id and keeps the drawing order', () => {
    const b = { actors: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], brandAt: 1 };
    const out = applyPatch(b, {
      actors: [{ id: 'b', x: 1 }, { id: 'd' }],
      remove: ['a'],
      brandAt: 2,
    });
    expect(out).toEqual({ actors: [{ id: 'b', x: 1 }, { id: 'c' }, { id: 'd' }], brandAt: 2 });
    expect(applyPatch(b, { order: ['c', 'a', 'b'] }).actors).toEqual([
      { id: 'c' },
      { id: 'a' },
      { id: 'b' },
    ]);
    expect(b.actors).toHaveLength(3);
  });

  it('accepts only specific pages of official sites', () => {
    expect(officialUrl('https://developer.mozilla.org/docs/x')).toBeTruthy();
    for (const bad of [
      'http://developer.mozilla.org/x',
      'https://developer.mozilla.org/',
      'https://developer.mozilla.org.evil.com/x',
      'https://127.0.0.1/x',
      'https://a@developer.mozilla.org/x',
      'file:///etc/passwd',
      7,
    ]) {
      expect(officialUrl(bad)).toBeNull();
    }
  });
});

it('keeps the files of the last version only where the app can read them', async () => {
  const s = await setup();
  const c = await s.manager.start(team, null);
  await s.manager.idle();
  expect(await readFile(s.manager.file(c.id, 'video') ?? '', 'utf8')).toContain('/video');
});
