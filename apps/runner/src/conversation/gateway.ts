import type { RunManager } from '../manager.ts';
import type { TurnAction, TurnDesk } from './desk.ts';
import { type ConversationProfile, conversationProfile } from './profiles.ts';
import type { TurnRequest } from './validate.ts';

/**
 * Agent Gateway of the voice calls (ADR-0020). One turn = one short `claude -p` on the quick
 * lane, with the profile chosen by the backend. Runs are ephemeral: the ledger counts the
 * tokens, the disk never gets what was said. Nothing runs between turns.
 */

/** A change the agent suggests; the director confirms it in the browser. */
export type Proposal =
  | { kind: 'event'; title: string; date: string; time: string; durationMinutes: number }
  | { kind: 'task'; title: string; priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' };

export interface TurnReply {
  turnId: string;
  runId: string;
  /** Plain text, ready to be spoken and shown as caption. */
  reply: string;
  proposals: Proposal[];
  /** What the agent already did on the server (applied without confirmation, with undo). */
  actions: TurnAction[];
  /** Time the runner took (queue + agent), for latency notes. */
  ms: number;
}

export class TurnError extends Error {
  readonly status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
const MAX_PROPOSALS = 5;

/** The prompt of one turn: context, the call so far and the new line. */
export function turnPrompt(t: TurnRequest, serverContext = ''): string {
  const lines = t.history.map((h) => `${h.from === 'director' ? 'Diretor' : 'Você'}: ${h.text}`);
  const context = [t.context, serverContext].filter(Boolean).join('\n\n');
  return [
    context ? `Contexto (agora):\n${context}` : 'Contexto: nenhum dado disponível.',
    lines.length ? `Conversa até aqui:\n${lines.join('\n')}` : 'A chamada acabou de começar.',
    `Diretor: ${t.text}`,
    'Responda agora, só a sua fala (e o bloco JSON, se houver).',
  ].join('\n\n');
}

function asText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim();
  return t && t.length <= max ? t : null;
}

function readProposal(raw: unknown): Proposal | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Record<string, unknown>;
  const title = asText(p.titulo, 120);
  if (!title) return null;
  if (p.tipo === 'evento') {
    const date = typeof p.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.data) ? p.data : null;
    const time =
      typeof p.hora === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(p.hora) ? p.hora : null;
    if (!date || !time) return null;
    const d = Number(p.duracaoMin);
    const durationMinutes = Number.isInteger(d) && d >= 5 && d <= 480 ? d : 30;
    return { kind: 'event', title, date, time, durationMinutes };
  }
  if (p.tipo === 'tarefa') {
    const asked = p.prioridade as (typeof PRIORITIES)[number];
    const priority = PRIORITIES.includes(asked) ? asked : 'MEDIUM';
    return { kind: 'task', title, priority };
  }
  return null;
}

/** Plain speech: no markdown marks, links or code. */
export function toSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^\s{0,3}(#{1,6}|[-*•>]|\d+[.)])\s+/gm, '')
    .replace(/(\*\*|__|\*|_|~~)(\S[^*_~]*?)\1/g, '$2')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Splits the agent's answer into what is said and what is proposed. Never throws. */
export function parseTurnAnswer(answer: string): {
  reply: string;
  proposals: Proposal[];
  /** Raw `acoes` of the block, not capped (each desk has its limit); only profiles with a desk act on them. */
  actions: unknown[];
} {
  const blocks = [...answer.matchAll(/```json\s*([\s\S]*?)```/g)];
  let proposals: Proposal[] = [];
  let actions: unknown[] = [];
  const last = blocks.at(-1)?.[1];
  if (last) {
    try {
      const parsed = JSON.parse(last) as { propostas?: unknown; acoes?: unknown };
      if (Array.isArray(parsed?.propostas)) {
        proposals = parsed.propostas
          .map(readProposal)
          .filter((p): p is Proposal => p !== null)
          .slice(0, MAX_PROPOSALS);
      }
      if (Array.isArray(parsed?.acoes)) actions = parsed.acoes;
    } catch {
      proposals = [];
      actions = [];
    }
  }
  return { reply: toSpeech(answer), proposals, actions };
}

export class ConversationGateway {
  private readonly runs: RunManager;
  private readonly now: () => number;
  private readonly desks: Readonly<Record<string, TurnDesk>>;

  /** `desks`: server-side data and powers per profile id (e.g. the accountant's book). */
  constructor(
    runs: RunManager,
    opts: { now?: () => number; desks?: Readonly<Record<string, TurnDesk>> } = {},
  ) {
    this.runs = runs;
    this.now = opts.now ?? Date.now;
    this.desks = opts.desks ?? {};
  }

  /** One turn. `signal` aborts it (the browser hung up or interrupted): the run is cancelled. */
  async turn(t: TurnRequest, signal?: AbortSignal): Promise<TurnReply> {
    const profile = conversationProfile(t.profileId) as ConversationProfile;
    const started = this.now();
    const desk = Object.hasOwn(this.desks, profile.id) ? this.desks[profile.id] : undefined;
    const serverContext = desk ? await desk.context(t) : '';
    const run = await this.runs.submit({
      floorId: profile.floorId,
      repository: null,
      files: {},
      label: 'Conversa com o diretor',
      employeeId: t.employeeId,
      agentName: t.agentName,
      role: profile.role,
      systemPrompt: profile.systemPrompt,
      prompt: turnPrompt(t, serverContext),
      allowedTools: [...profile.allowedTools],
      model: profile.model,
      ...(profile.effort ? { effort: profile.effort } : {}),
      push: false,
      timeoutMinutes: profile.timeoutMinutes,
      ephemeral: true,
    });
    const cancel = () => void this.runs.cancel(run.id);
    if (signal?.aborted) cancel();
    else signal?.addEventListener('abort', cancel, { once: true });
    try {
      const done = await this.runs.waitFinal(run.id);
      const output = this.runs.takeOutput(run.id);
      if (signal?.aborted || done?.status === 'CANCELLED') {
        throw new TurnError('conversa interrompida', 409);
      }
      if (done?.status === 'TIMED_OUT') throw new TurnError('a resposta demorou demais', 504);
      if (done?.status !== 'SUCCEEDED' || output === null) {
        throw new TurnError(done?.error ? `o agente falhou: ${done.error}` : 'o agente falhou');
      }
      const { reply, proposals, actions: asked } = parseTurnAnswer(output);
      if (!reply && proposals.length === 0 && asked.length === 0) {
        throw new TurnError('o agente não respondeu');
      }
      const actions = desk && asked.length > 0 ? await desk.apply(asked, t, signal) : [];
      if (signal?.aborted) throw new TurnError('conversa interrompida', 409);
      // The project manager read the code during the turn: his answer is part of what he says.
      const read = actions.flatMap((a) => (a.kind === 'code_answered' ? [toSpeech(a.answer)] : []));
      return {
        turnId: t.turnId,
        runId: run.id,
        reply: [reply, ...read].filter(Boolean).join(' '),
        proposals,
        actions,
        ms: this.now() - started,
      };
    } finally {
      signal?.removeEventListener('abort', cancel);
    }
  }
}
