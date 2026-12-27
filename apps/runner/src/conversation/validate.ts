import { isDay } from '../finance/book.ts';
import { conversationProfile } from './profiles.ts';

/** One spoken turn sent by the browser (ADR-0020). */
export interface TurnRequest {
  profileId: string;
  /** Simulation id of the employee on the call (the ledger shows it). */
  employeeId: string;
  agentName: string;
  /** Browser-made id: lets the browser drop late answers; echoed back. */
  turnId: string;
  /** What the director just said or typed (final transcript only). */
  text: string;
  /** Earlier turns of this call, oldest first. */
  history: Array<{ from: 'director' | 'agent'; text: string }>;
  /** What the agent needs to know right now (agenda, tasks, date), written by the browser. */
  context: string;
  /** The director's local day (`YYYY-MM-DD`); the runner's UTC day when missing. */
  today: string;
}

export const MAX_TURN_TEXT = 2000;
export const MAX_HISTORY = 16;
export const MAX_HISTORY_TEXT = 1500;
export const MAX_CONTEXT = 12_000;

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (field: string): Result<never> => ({ ok: false, error: `campo inválido: ${field}` });

const ID = /^[A-Za-z0-9_.:-]{1,80}$/;

function str(v: unknown, min: number, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length < min || t.length > max ? null : t;
}

/** Body of `POST /conversations/turn`. Never throws; unknown fields are dropped. */
export function validateTurn(body: unknown): Result<TurnRequest> {
  if (typeof body !== 'object' || body === null) return fail('corpo');
  const b = body as Record<string, unknown>;
  if (typeof b.profileId !== 'string' || !conversationProfile(b.profileId)) {
    return { ok: false, error: 'perfil de conversa desconhecido' };
  }
  if (typeof b.employeeId !== 'string' || !ID.test(b.employeeId)) return fail('employeeId');
  const agentName = str(b.agentName, 1, 80);
  if (agentName === null || /[\r\n]/.test(agentName)) return fail('agentName');
  if (typeof b.turnId !== 'string' || !ID.test(b.turnId)) return fail('turnId');
  const text = str(b.text, 1, MAX_TURN_TEXT);
  if (text === null) return fail('text');
  const rawHistory = b.history ?? [];
  if (!Array.isArray(rawHistory) || rawHistory.length > MAX_HISTORY) return fail('history');
  const history: TurnRequest['history'] = [];
  for (const item of rawHistory) {
    const i = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
    const t = str(i.text, 1, MAX_HISTORY_TEXT);
    if ((i.from !== 'director' && i.from !== 'agent') || t === null) return fail('history');
    history.push({ from: i.from, text: t });
  }
  const context = b.context === undefined ? '' : str(b.context, 0, MAX_CONTEXT);
  if (context === null) return fail('context');
  if (b.today !== undefined && !isDay(b.today)) return fail('today');
  const today = (b.today as string | undefined) ?? new Date().toISOString().slice(0, 10);
  return {
    ok: true,
    value: {
      profileId: b.profileId,
      employeeId: b.employeeId,
      agentName,
      turnId: b.turnId,
      text,
      history,
      context,
      today,
    },
  };
}
