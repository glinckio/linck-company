import type { FloorId } from '@empresa/core';

/**
 * Client of the agent runner (apps/runner, ADR-0014/0015). The browser only reads: the
 * runner keeps the Claude and GitHub tokens; here we hold just its own API token.
 */
export interface SpendLine {
  runs: number;
  runsWithoutUsage: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  costUsd: number;
}

export interface Ledger {
  since: string;
  until: string;
  estimate: true;
  currency: 'USD';
  totals: SpendLine;
  byFloor: Array<SpendLine & { floorId: FloorId }>;
  byAgent: Array<
    SpendLine & { employeeId: string; agentName: string; role: string; floorId: FloorId }
  >;
  byDay: Array<SpendLine & { day: string }>;
  byModel: Array<SpendLine & { model: string }>;
}

export interface RunnerHealth {
  ok: boolean;
  engine: string;
  running: number;
}

export class RunnerError extends Error {}

/** Trims and validates the runner address (http on localhost only, https elsewhere). */
export function normalizeRunnerUrl(raw: string): string | null {
  const value = raw.trim().replace(/\/+$/, '');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return null;
  if (url.search || url.hash || url.username || url.password) return null;
  return value;
}

async function call<T>(base: string, path: string, token: string | null): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
  } catch {
    throw new RunnerError('Runner fora do ar ou bloqueando este endereço (CORS).');
  }
  if (res.status === 401) throw new RunnerError('Token do runner recusado.');
  if (!res.ok) throw new RunnerError(`O runner respondeu ${res.status}.`);
  return (await res.json()) as T;
}

export function readHealth(base: string): Promise<RunnerHealth> {
  return call<RunnerHealth>(base, '/health', null);
}

/** Spend of the last `days` days, grouped by the director's local day. */
export function readLedger(
  base: string,
  token: string,
  days: number,
  tzOffsetMinutes = -new Date().getTimezoneOffset(),
): Promise<Ledger> {
  return call<Ledger>(base, `/ledger?days=${days}&tzOffset=${tzOffsetMinutes}`, token);
}
