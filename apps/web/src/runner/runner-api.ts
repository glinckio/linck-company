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

async function call<T>(
  base: string,
  path: string,
  token: string | null,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch {
    throw new RunnerError('Runner fora do ar ou bloqueando este endereço (CORS).');
  }
  if (res.status === 401) throw new RunnerError('Token do runner recusado.');
  if (!res.ok) {
    const detail = ((await res.json().catch(() => null)) as { error?: unknown } | null)?.error;
    throw new RunnerError(
      typeof detail === 'string' ? `Runner: ${detail}.` : `O runner respondeu ${res.status}.`,
    );
  }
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

// --- Team flow (ADR-0014, stage 3) ----------------------------------------------------------

export const FLOW_ROLES = [
  'PRODUCT_OWNER',
  'SOFTWARE_ARCHITECT',
  'TECH_LEAD',
  'FULLSTACK_DEVELOPER',
  'QA_ENGINEER',
  'CODE_REVIEWER',
] as const;
export type FlowRole = (typeof FLOW_ROLES)[number];

export type FlowStatus = 'RUNNING' | 'AWAITING_APPROVAL' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
export type StepKind =
  'REQUIREMENTS' | 'ARCHITECTURE' | 'PLAN' | 'IMPLEMENTATION' | 'QA' | 'REVIEW' | 'PULL_REQUEST';

export interface FlowStep {
  kind: StepKind;
  role: FlowRole | null;
  agentName: string | null;
  attempt: number;
  status: 'RUNNING' | 'DONE' | 'FAILED' | 'CANCELLED';
  runId: string | null;
  startedAt: string;
  document: string | null;
  verdict: 'APPROVED' | 'CHANGES' | null;
  note: string | null;
}

export interface Flow {
  id: string;
  request: { projectId: string; title: string; description: string; floorId: FloorId };
  branch: string;
  status: FlowStatus;
  steps: FlowStep[];
  feedback: Array<{ at: string; text: string }>;
  reworks: number;
  pullRequestUrl: string | null;
  error: string | null;
  createdAt: string;
}

export interface NewFlow {
  floorId: FloorId;
  repository: string;
  projectId: string;
  projectName: string;
  title: string;
  description: string;
  setupCommand?: string;
  testCommand?: string;
  team: Record<FlowRole, { employeeId: string; agentName: string }>;
}

export const listFlows = (base: string, token: string, projectId: string) =>
  call<{ flows: Flow[] }>(base, `/flows?projectId=${encodeURIComponent(projectId)}`, token).then(
    (r) => r.flows,
  );

export const startFlow = (base: string, token: string, request: NewFlow) =>
  call<{ flow: Flow }>(base, '/flows', token, { method: 'POST', body: request }).then(
    (r) => r.flow,
  );

export const flowAction = (
  base: string,
  token: string,
  id: string,
  action: 'approve' | 'cancel' | 'revise' | 'retry',
  comment?: string,
) =>
  call<{ flow: Flow }>(base, `/flows/${encodeURIComponent(id)}/${action}`, token, {
    method: 'POST',
    ...(action === 'revise' ? { body: { comment } } : {}),
  }).then((r) => r.flow);

// --- What the agents are doing (ADR-0014, stage 4) -------------------------------------------

export interface AgentActivityLine {
  employeeId: string;
  floorId: FloorId;
  agentName: string;
  role: string;
  runId: string;
  status: string;
  summary: string;
  detail: string | null;
  since: string;
}

export const readActivity = (base: string, token: string) =>
  call<{ agents: AgentActivityLine[] }>(base, '/activity', token).then((r) => r.agents);
