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
  finishedAt: string | null;
  document: string | null;
  verdict: 'APPROVED' | 'CHANGES' | null;
  note: string | null;
}

export interface Flow {
  id: string;
  request: {
    projectId: string;
    title: string;
    description: string;
    floorId: FloorId;
    repository?: string;
  };
  branch: string;
  status: FlowStatus;
  steps: FlowStep[];
  feedback: Array<{ at: string; text: string }>;
  reworks: number;
  pullRequestUrl: string | null;
  error: string | null;
  createdAt: string;
  finishedAt?: string | null;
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

export const listFlows = (base: string, token: string, projectId?: string) =>
  call<{ flows: Flow[] }>(
    base,
    projectId ? `/flows?projectId=${encodeURIComponent(projectId)}&limit=200` : '/flows?limit=200',
    token,
  ).then((r) => r.flows);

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

// --- Project plans (ADR-0016) ----------------------------------------------------------------

export type PlanStatus =
  'PLANNING' | 'AWAITING_APPROVAL' | 'RUNNING' | 'PAUSED' | 'SUCCEEDED' | 'CANCELLED';
export type PlanItemStatus = 'PENDING' | 'IN_PROGRESS' | 'WAITING_MERGE' | 'DONE' | 'SKIPPED';

export interface PlanItem {
  id: string;
  title: string;
  description: string;
  status: PlanItemStatus;
  flowId: string | null;
  pullRequestUrl: string | null;
  pullRequestNumber: number | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface Plan {
  id: string;
  request: {
    floorId: FloorId;
    repository: string;
    projectId: string;
    projectName: string;
    goal: string;
    budgetUsd: number;
    setupCommand?: string;
    testCommand?: string;
  };
  status: PlanStatus;
  items: PlanItem[];
  planning: Array<{
    runId: string | null;
    agentName: string;
    status: 'RUNNING' | 'DONE' | 'FAILED' | 'CANCELLED';
    startedAt: string;
    finishedAt: string | null;
    document: string | null;
  }>;
  feedback: Array<{ at: string; text: string }>;
  approvedAt: string | null;
  spentUsd: number;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export type NewPlan = Omit<NewFlow, 'title' | 'description'> & {
  goal: string;
  budgetUsd: number;
};

export type PlanAction =
  | { action: 'approve' | 'retry' | 'skip' | 'cancel' }
  | { action: 'revise'; comment: string }
  | { action: 'items'; items: Array<{ title: string; description: string }> }
  | { action: 'budget'; budgetUsd: number };

export const listPlans = (base: string, token: string) =>
  call<{ plans: Plan[] }>(base, '/plans?limit=200', token).then((r) => r.plans);

export const startPlan = (base: string, token: string, request: NewPlan) =>
  call<{ plan: Plan }>(base, '/plans', token, { method: 'POST', body: request }).then(
    (r) => r.plan,
  );

export const planAction = (base: string, token: string, id: string, act: PlanAction) => {
  const { action, ...body } = act;
  return call<{ plan: Plan }>(base, `/plans/${encodeURIComponent(id)}/${action}`, token, {
    method: 'POST',
    ...(Object.keys(body).length ? { body } : {}),
  }).then((r) => r.plan);
};

// --- New repositories (ADR-0017, floor 1 only) -----------------------------------------------

export const createRepository = (
  base: string,
  token: string,
  body: { floorId: FloorId; name: string; description: string; private: boolean },
) =>
  call<{ repository: { fullName: string; url: string } }>(base, '/repos', token, {
    method: 'POST',
    body,
  }).then((r) => r.repository);

// --- Personal finances (ADR-0018, kept on the runner) ----------------------------------------

export type EntryKind = 'EXPENSE' | 'INCOME';

export interface FinanceEntry {
  id: string;
  date: string;
  kind: EntryKind;
  amountCents: number;
  category: string;
  description: string;
  recurringId: string | null;
  createdAt: string;
}

export interface RecurringItem {
  id: string;
  name: string;
  kind: EntryKind;
  amountCents: number;
  category: string;
  dayOfMonth: number;
  active: boolean;
  startMonth: string;
  createdAt: string;
}

export interface FinanceReport {
  id: string;
  month: string;
  status: 'RUNNING' | 'DONE' | 'FAILED';
  runId: string | null;
  agentName: string;
  document: string | null;
  error: string | null;
  costUsd: number | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface MonthSummary {
  month: string;
  incomeCents: number;
  expenseCents: number;
  balanceCents: number;
  byCategory: Array<{ category: string; spentCents: number; budgetCents: number | null }>;
}

export interface FinanceView {
  month: string;
  today: string;
  summary: MonthSummary;
  previous: MonthSummary;
  entries: FinanceEntry[];
  recurring: RecurringItem[];
  budgets: Record<string, number>;
  reports: FinanceReport[];
  categories: { expense: string[]; income: string[] };
}

/** Amounts go in reais (up to 2 decimals); the runner stores cents. */
export interface NewEntry {
  date: string;
  kind: EntryKind;
  amount: number;
  category: string;
  description: string;
}

export interface NewRecurring {
  name: string;
  kind: EntryKind;
  amount: number;
  category: string;
  dayOfMonth: number;
  active?: boolean;
  startMonth?: string;
}

export const getFinance = (base: string, token: string, month: string, today: string) =>
  call<FinanceView>(base, `/finance?month=${month}&today=${today}`, token);

export const financePost = <T>(base: string, token: string, path: string, body: unknown) =>
  call<{ ok: true; value: T }>(base, `/finance/${path}`, token, { method: 'POST', body }).then(
    (r) => r.value,
  );

// --- Meetings (ADR-0019, floor 1) -------------------------------------------------------------

export type MeetingKind = 'PROJECT' | 'LEAD';
export type MeetingStatus = 'SCHEDULED' | 'LIVE' | 'ENDED' | 'CANCELLED';
export type Speaker = 'ME' | 'CLIENT';

export interface Segment {
  id: string;
  speaker: Speaker;
  label: string | null;
  text: string;
  atMs: number;
  receivedAt: string;
}

export interface NewMeeting {
  floorId: FloorId;
  kind: MeetingKind;
  title: string;
  projectId: string | null;
  projectName: string | null;
  repository: string | null;
  clientName: string | null;
  objective: string;
  context: string;
  agenda: string[];
  /** ISO with offset. */
  scheduledAt: string;
  durationMinutes: number;
}

export interface MeetingCalendar {
  source: 'GOOGLE' | 'LOCAL';
  eventId: string | null;
  link: string | null;
}

/** A live hint for the director (ADR-0019 part B). */
export interface Insight {
  id: string;
  kind: 'question' | 'alert';
  title: string;
  body: string;
  sourceIds: string[];
  resolution: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface MeetingAssist {
  cursor: number;
  /** What the objective still needs; null before the helper's first run. */
  pending: string[] | null;
  objectiveReachedAt: string | null;
  busy: boolean;
  lastRunAt: string | null;
  error: string | null;
}

export interface MeetingBriefing {
  status: 'RUNNING' | 'READY' | 'FAILED';
  text: string | null;
  error: string | null;
  at: string;
}

/** Written when the meeting ends (ADR-0019 part C). */
export interface MeetingMinutes {
  status: 'RUNNING' | 'READY' | 'FAILED';
  text: string | null;
  outcome: 'PLAN' | 'PROPOSAL' | null;
  planGoal: string | null;
  error: string | null;
  at: string;
}

export interface MeetingSummary extends NewMeeting {
  id: string;
  status: MeetingStatus;
  segmentCount: number;
  calendar: MeetingCalendar | null;
  /** Older runners leave these out. */
  insights?: Insight[];
  assist?: MeetingAssist;
  briefing?: MeetingBriefing | null;
  minutes?: MeetingMinutes | null;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  endedAt: string | null;
}

export interface Meeting extends MeetingSummary {
  segments: Segment[];
}

export const listMeetings = (base: string, token: string) =>
  call<{ meetings: MeetingSummary[] }>(base, '/meetings?limit=100', token).then((r) => r.meetings);

export const getMeeting = (base: string, token: string, id: string, after = 0) =>
  call<{ meeting: Meeting }>(
    base,
    `/meetings/${encodeURIComponent(id)}?after=${after}`,
    token,
  ).then((r) => r.meeting);

export const createMeeting = (base: string, token: string, body: NewMeeting) =>
  call<{ meeting: MeetingSummary }>(base, '/meetings', token, { method: 'POST', body }).then(
    (r) => r.meeting,
  );

export const meetingAction = (
  base: string,
  token: string,
  id: string,
  action: 'start' | 'end' | 'cancel' | 'briefing' | 'minutes',
) =>
  call<{ meeting: MeetingSummary }>(base, `/meetings/${encodeURIComponent(id)}/${action}`, token, {
    method: 'POST',
  }).then((r) => r.meeting);

export const sendSegments = (
  base: string,
  token: string,
  id: string,
  segments: Array<{ speaker: Speaker; label: string | null; text: string; atMs: number }>,
) =>
  call<{ count: number | null }>(base, `/meetings/${encodeURIComponent(id)}/segments`, token, {
    method: 'POST',
    body: { segments },
  });

export const sttTicket = (base: string, token: string) =>
  call<{ token: string; url: string; modelId: string }>(base, '/stt/token', token, {
    method: 'POST',
  });

export const setMeetingCalendar = (
  base: string,
  token: string,
  id: string,
  body: MeetingCalendar,
) =>
  call<{ meeting: MeetingSummary }>(base, `/meetings/${encodeURIComponent(id)}/calendar`, token, {
    method: 'POST',
    body,
  }).then((r) => r.meeting);

export const suggestAgenda = (
  base: string,
  token: string,
  body: Pick<
    NewMeeting,
    'kind' | 'objective' | 'context' | 'projectName' | 'repository' | 'clientName'
  >,
) =>
  call<{ agenda: string[] }>(base, '/meetings/agenda', token, { method: 'POST', body }).then(
    (r) => r.agenda,
  );
