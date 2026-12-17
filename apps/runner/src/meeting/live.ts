import type { RunManager } from '../manager.ts';
import type { RunStore } from '../store.ts';
import { ASSISTANT } from './assistant.ts';
import type { AssistOutcome, MeetingManager } from './manager.ts';
import type { InsightKind, Meeting } from './types.ts';

/**
 * The live helper (ADR-0019 part B): while a meeting is being listened to, a quick
 * `claude -p --model haiku` reads the new lines every ~20 s and gives the director short
 * questions and alerts toward the objective, settles old ones and tracks what is missing.
 * Ideas from the Eartrack: wait for enough new text or a pause, never repeat, a few at a time.
 */
export interface LiveOptions {
  /** How often meetings are checked. */
  tickMs?: number;
  /** Minimum time between two runs of one meeting. */
  minGapMs?: number;
  /** A pause this long after new lines is enough to run. */
  quietMs?: number;
  /** This much new text is enough to run (if the gap allows). */
  minChars?: number;
  /** After a failed run, wait this long. */
  retryMs?: number;
  now?: () => number;
}

const WINDOW_LINES = 60;
const LINE_MAX = 300;
const CONTEXT_MAX = 2000;

const SYSTEM = `Você acompanha, em silêncio, uma chamada do diretor de uma pequena empresa de software
com um cliente. O diretor lê suas dicas na tela enquanto fala. Responda em português do Brasil.
Seja curto e útil: só diga algo quando ajudar a chegar ao objetivo da reunião. Não invente fatos.
Não use ferramentas.`;

const FORMAT = `Responda só com um bloco \`\`\`json neste formato:
\`\`\`json
{
  "pendente": ["o que ainda falta para cumprir o objetivo (até 6 itens; [] se cumprido)"],
  "resolvidos": [{"id": "I2", "resolucao": "como a conversa respondeu (até 120 caracteres)"}],
  "insights": [{"tipo": "pergunta", "titulo": "até 80 caracteres", "texto": "até 160 caracteres", "falas": ["S12"]}]
}
\`\`\`
Regras:
- "tipo": "pergunta" (algo que o diretor deveria perguntar agora) ou "alerta" (risco,
  contradição, promessa perigosa, ponto do objetivo esquecido).
- No máximo 3 insights novos, e só se valerem a pena; [] é uma boa resposta.
- Nunca repita um insight que já existe (aberto ou resolvido), nem com outras palavras.
- Em "resolvidos", só ids de insights abertos que as falas novas responderam.
- "falas": ids das falas que motivaram o insight.`;

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s);
const who = (m: Meeting, s: Meeting['segments'][number]) =>
  s.speaker === 'ME' ? 'Diretor' : (s.label ?? m.clientName ?? 'Cliente');

/** The prompt for one run: the meeting, what the helper already said and the recent lines. */
export function assistPrompt(m: Meeting, cursor: number): string {
  const start = Math.max(0, cursor - WINDOW_LINES);
  const lines = m.segments.slice(start, cursor).map((s, i) => {
    const mark = start + i >= m.assist.cursor ? '*' : ' ';
    return `${mark}${s.id} [${who(m, s)}] ${clip(s.text, LINE_MAX)}`;
  });
  const open = m.insights.filter((i) => !i.resolution);
  const closed = m.insights.filter((i) => i.resolution);
  const about =
    m.kind === 'PROJECT'
      ? `Projeto existente: ${m.projectName}${m.repository ? ` (${m.repository})` : ''}`
      : `Cliente novo: ${m.clientName} (possível projeto)`;
  return [
    `Reunião: ${m.title}`,
    about,
    `Objetivo: ${m.objective}`,
    m.context ? `Contexto:\n${clip(m.context, CONTEXT_MAX)}` : '',
    m.agenda.length ? `Pauta:\n${m.agenda.map((a) => `- ${a}`).join('\n')}` : '',
    m.assist.pending
      ? `Faltava para o objetivo:\n${m.assist.pending.map((p) => `- ${p}`).join('\n') || '- nada'}`
      : '',
    open.length
      ? `Insights abertos:\n${open.map((i) => `${i.id} (${i.kind === 'question' ? 'pergunta' : 'alerta'}) ${i.title}`).join('\n')}`
      : 'Insights abertos: nenhum',
    closed.length
      ? `Já resolvidos (não repita):\n${closed.map((i) => `${i.id} ${i.title}`).join('\n')}`
      : '',
    `Conversa (as falas novas têm *):\n${lines.join('\n')}`,
    FORMAT,
  ]
    .filter(Boolean)
    .join('\n\n');
}

const str = (v: unknown, max: number) =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const KINDS: Record<string, InsightKind> = {
  pergunta: 'question',
  question: 'question',
  alerta: 'alert',
  alert: 'alert',
};

/** Reads the helper's answer; null when it is not the expected JSON. */
export function parseAssist(answer: string, cursor: number): AssistOutcome | null {
  const blocks = [...answer.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)];
  const raw = blocks.at(-1)?.[1] ?? answer;
  let data: unknown;
  try {
    data = JSON.parse(raw.trim());
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v : []);
  if (!Array.isArray(d.pendente) && !Array.isArray(d.insights)) return null;
  return {
    cursor,
    pending: list(d.pendente)
      .map((p) => str(p, 120))
      .filter(Boolean)
      .slice(0, 8),
    resolved: list(d.resolvidos)
      .map((r) => r as Record<string, unknown>)
      .filter((r) => typeof r?.id === 'string' && /^I\d{1,4}$/.test(r.id))
      .map((r) => ({ id: r.id as string, resolution: str(r.resolucao, 160) || 'resolvido' })),
    insights: list(d.insights)
      .map((n) => n as Record<string, unknown>)
      .filter((n) => n && KINDS[String(n.tipo)] && str(n.titulo, 80))
      .map((n) => ({
        kind: KINDS[String(n.tipo)] as InsightKind,
        title: str(n.titulo, 80),
        body: str(n.texto, 200),
        sourceIds: list(n.falas)
          .filter((s): s is string => typeof s === 'string' && /^S\d{1,5}$/.test(s))
          .slice(0, 6),
      }))
      .slice(0, 5),
  };
}

export class LiveInsights {
  private readonly meetings: MeetingManager;
  private readonly runs: RunManager;
  private readonly store: RunStore;
  private readonly tickMs: number;
  private readonly minGapMs: number;
  private readonly quietMs: number;
  private readonly minChars: number;
  private readonly retryMs: number;
  private readonly now: () => number;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    meetings: MeetingManager,
    runs: RunManager,
    store: RunStore,
    options: LiveOptions = {},
  ) {
    this.meetings = meetings;
    this.runs = runs;
    this.store = store;
    this.tickMs = options.tickMs ?? 2000;
    this.minGapMs = options.minGapMs ?? 20_000;
    this.quietMs = options.quietMs ?? 8000;
    this.minChars = options.minChars ?? 120;
    this.retryMs = options.retryMs ?? 60_000;
    this.now = options.now ?? Date.now;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), this.tickMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Whether a meeting has enough new talk for a run now. */
  due(m: Meeting): boolean {
    if (m.status !== 'LIVE' || m.assist.busy) return false;
    const fresh = m.segments.slice(m.assist.cursor);
    if (fresh.length === 0) return false;
    const now = this.now();
    const last = m.assist.lastRunAt ? Date.parse(m.assist.lastRunAt) : 0;
    if (now - last < (m.assist.error ? this.retryMs : this.minGapMs)) return false;
    const chars = fresh.reduce((n, s) => n + s.text.length, 0);
    if (chars >= this.minChars) return true;
    const lastLine = Date.parse(fresh.at(-1)?.receivedAt ?? '') || now;
    return now - lastLine >= this.quietMs;
  }

  /** Starts a run for every meeting that is due; resolves when they finish (tests). */
  tick(): Promise<void> {
    return Promise.all(
      this.meetings
        .live()
        .filter((m) => this.due(m))
        .map((m) => this.run(m.id)),
    ).then(() => undefined);
  }

  private async run(id: string): Promise<void> {
    const taken = await this.meetings.assistBusy(id);
    if (typeof taken === 'string') return;
    const m = this.meetings.raw(id);
    if (!m) return;
    try {
      const run = await this.runs.submit({
        floorId: 'floor.1',
        repository: null,
        files: {},
        label: 'Insights da reunião',
        employeeId: ASSISTANT.employeeId,
        agentName: ASSISTANT.agentName,
        role: 'MEETING_ASSISTANT',
        systemPrompt: SYSTEM,
        prompt: assistPrompt(m, taken.cursor),
        allowedTools: [],
        model: 'haiku',
        push: false,
        timeoutMinutes: 2,
      });
      const done = await this.runs.waitFinal(run.id);
      if (done?.status !== 'SUCCEEDED') {
        await this.meetings.assistFailed(id, done?.error ?? 'o assistente não terminou');
        return;
      }
      const out = parseAssist(
        done.result?.summary ?? this.store.get(run.id)?.result?.summary ?? '',
        taken.cursor,
      );
      if (!out) {
        await this.meetings.assistFailed(id, 'o assistente respondeu fora do formato');
        return;
      }
      await this.meetings.applyAssist(id, out);
    } catch (e) {
      await this.meetings.assistFailed(id, e instanceof Error ? e.message : 'falha no assistente');
    }
  }
}
