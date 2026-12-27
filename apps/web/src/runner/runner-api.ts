import type { FloorId } from '@empresa/core';
import type { ContentBrief, VoiceAlert } from './content-api.ts';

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

export async function call<T>(
  base: string,
  path: string,
  token: string | null,
  init: { method?: string; body?: unknown; signal?: AbortSignal } = {},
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
      ...(init.signal ? { signal: init.signal } : {}),
    });
  } catch (e) {
    if (init.signal?.aborted) throw e;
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
  'UI_DESIGNER',
  'DESIGN_REVIEWER',
] as const;
export type FlowRole = (typeof FLOW_ROLES)[number];

/**
 * Roles each floor's flow needs (ADR-0021, mirrors the runner's `pipeline.ts`): the 1st floor
 * has no architect, QA or code reviewer, and has a designer and a design reviewer.
 */
export const FLOOR_FLOW_ROLES: Readonly<Record<FloorId, readonly FlowRole[]>> = {
  // The content house takes no software project (ADR-0025).
  'floor.3': [],
  'floor.1': [
    'PRODUCT_OWNER',
    'TECH_LEAD',
    'UI_DESIGNER',
    'DESIGN_REVIEWER',
    'FULLSTACK_DEVELOPER',
  ],
  'floor.2': [
    'PRODUCT_OWNER',
    'SOFTWARE_ARCHITECT',
    'TECH_LEAD',
    'FULLSTACK_DEVELOPER',
    'QA_ENGINEER',
    'CODE_REVIEWER',
  ],
};

export type FlowStatus = 'RUNNING' | 'AWAITING_APPROVAL' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
export type StepKind =
  | 'REQUIREMENTS'
  | 'ARCHITECTURE'
  | 'DESIGN'
  | 'DESIGN_REVIEW'
  | 'PLAN'
  | 'IMPLEMENTATION'
  | 'QA'
  | 'REVIEW'
  | 'PULL_REQUEST';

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
    /** Sent by the runner; missing in old stand-ins. */
    projectName?: string;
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
  team: Partial<Record<FlowRole, { employeeId: string; agentName: string }>>;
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
  call<{
    agents: AgentActivityLine[];
    content?: ContentBrief | null;
    voiceAlert?: VoiceAlert | null;
  }>(base, '/activity', token);

// --- Project plans (ADR-0016) ----------------------------------------------------------------

export type PlanStatus =
  'PLANNING' | 'AWAITING_APPROVAL' | 'RUNNING' | 'PAUSED' | 'SUCCEEDED' | 'CANCELLED';
export type PlanItemStatus =
  | 'PENDING'
  | 'BREAKDOWN'
  | 'AWAITING_APPROVAL'
  | 'IN_PROGRESS'
  | 'WAITING_MERGE'
  | 'DONE'
  | 'SKIPPED';

export interface PlanningStep {
  runId: string | null;
  agentName: string;
  status: 'RUNNING' | 'DONE' | 'FAILED' | 'CANCELLED';
  startedAt: string;
  finishedAt: string | null;
  document: string | null;
}

/** A small task of an epic (ADR-0023): one developer, one pull request. */
export type EpicTaskStatus = 'PENDING' | 'IN_PROGRESS' | 'WAITING_MERGE' | 'DONE' | 'SKIPPED';

export interface EpicTask {
  id: string;
  title: string;
  description: string;
  dependsOn: string[];
  ui: boolean;
  status: EpicTaskStatus;
  assignee: { employeeId: string; agentName: string } | null;
  flowId: string | null;
  pullRequestUrl: string | null;
  pullRequestNumber: number | null;
  startedAt: string | null;
  finishedAt: string | null;
}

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
  /** Epics mode (ADR-0023): the tech lead's architecture runs and the tasks. */
  breakdown?: PlanningStep[];
  tasks?: EpicTask[];
  epicApprovedAt?: string | null;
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
    /** 'epics' (ADR-0023): each step is an epic split into tasks; old plans have none. */
    mode?: 'steps' | 'epics';
  };
  status: PlanStatus;
  items: PlanItem[];
  planning: PlanningStep[];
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
  | { action: 'budget'; budgetUsd: number }
  | {
      action: 'epic-approve';
      itemId: string;
      tasks?: Array<{ title: string; description: string; dependsOn: number[]; ui: boolean }>;
    }
  | { action: 'epic-revise'; itemId: string; comment: string };

export const listPlans = (base: string, token: string) =>
  call<{ plans: Plan[] }>(base, '/plans?limit=200', token).then((r) => r.plans);

export const startPlan = (base: string, token: string, request: NewPlan) =>
  call<{ plan: Plan }>(base, '/plans', token, { method: 'POST', body: request }).then(
    (r) => r.plan,
  );

export const planAction = (base: string, token: string, id: string, act: PlanAction) => {
  if (act.action === 'epic-approve' || act.action === 'epic-revise') {
    const { action, itemId, ...body } = act;
    const verb = action === 'epic-approve' ? 'approve' : 'revise';
    const path = `/plans/${encodeURIComponent(id)}/epics/${encodeURIComponent(itemId)}/${verb}`;
    return call<{ plan: Plan }>(base, path, token, {
      method: 'POST',
      ...(Object.keys(body).length ? { body } : {}),
    }).then((r) => r.plan);
  }
  const { action, ...body } = act;
  return call<{ plan: Plan }>(base, `/plans/${encodeURIComponent(id)}/${action}`, token, {
    method: 'POST',
    ...(Object.keys(body).length ? { body } : {}),
  }).then((r) => r.plan);
};

/** The floor's GitHub account, read by the runner with its own token (the browser has none). */
export interface RunnerGitHubAccount {
  login: string;
  name: string | null;
  repos: Array<{
    fullName: string;
    private: boolean;
    description: string | null;
    language: string | null;
    pushedAt: string | null;
    id?: number;
    url?: string;
    defaultBranch?: string;
  }>;
}

export const readGitHubAccount = (base: string, token: string, floorId: FloorId) =>
  call<{ account: RunnerGitHubAccount }>(
    base,
    `/github/account?floorId=${encodeURIComponent(floorId)}`,
    token,
  ).then((r) => r.account);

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
  usualId?: string;
  createdAt: string;
}

/** What he usually spends in a month on something with no fixed day. */
export interface UsualSpending {
  id: string;
  name: string;
  category: string;
  monthlyCents: number;
  createdAt: string;
}

export interface FinanceNote {
  id: string;
  text: string;
  createdAt: string;
}

export interface OutlookMonth {
  month: string;
  incomeCents: number;
  fixedCents: number;
  plannedCents: number;
  usualCents: number;
  leftCents: number;
  expectedIncomeCents: number;
  expectedExpenseCents: number;
  endCents: number | null;
  endIfExpectedCents: number | null;
}

export interface ExpectedItem {
  id: string;
  kind: EntryKind;
  amountCents: number;
  category: string;
  description: string;
  date: string | null;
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

/** Will the money last until payday? (ADR-0021, computed by the runner.) */
export interface Forecast {
  today: string;
  basis: 'salary' | 'month';
  cycleStart: string;
  nextPayday: string;
  daysLeft: number;
  incomeCents: number;
  spentCents: number;
  /** Entered with a future date, before payday. Missing on older runners. */
  plannedExpenseCents?: number;
  plannedIncomeCents?: number;
  pendingExpenseCents: number;
  pendingIncomeCents: number;
  /** Money in the account today; null = never told. Missing on older runners. */
  usualCents?: number;
  accountCents?: number | null;
  /** Expected, not certain money, and how it would be with it. Missing on older runners. */
  expectedIncomeCents?: number;
  expectedExpenseCents?: number;
  ifExpectedCents?: number;
  ifExpectedPerDayCents?: number;
  availableCents: number;
  perDayCents: number;
  perWeekCents: number;
  avgDailyCents: number;
  projectedCents: number;
  status: 'ok' | 'tight' | 'over';
}

export interface FinanceView {
  month: string;
  today: string;
  /** Missing on runners from before ADR-0021. */
  forecast?: Forecast;
  summary: MonthSummary;
  previous: MonthSummary;
  entries: FinanceEntry[];
  recurring: RecurringItem[];
  budgets: Record<string, number>;
  /** Missing on older runners. */
  expected?: ExpectedItem[];
  usuals?: UsualSpending[];
  notes?: FinanceNote[];
  outlook?: OutlookMonth[];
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

// --- Voice calls with employees (ADR-0020) ---------------------------------------------------

export type CallProposal =
  | { kind: 'event'; title: string; date: string; time: string; durationMinutes: number }
  | { kind: 'task'; title: string; priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' };

export interface TurnBody {
  profileId: string;
  employeeId: string;
  agentName: string;
  turnId: string;
  text: string;
  history: Array<{ from: 'director' | 'agent'; text: string }>;
  context: string;
  /** The director's local day (`YYYY-MM-DD`). */
  today?: string;
}

/** What an agent already did on the runner during a call (ADR-0021); each one can be undone. */
export type CallAction =
  | { kind: 'entry_added'; entry: FinanceEntry }
  | { kind: 'entry_removed'; entry: FinanceEntry }
  // Expected money: not certain yet (outside the balance until it happens).
  | { kind: 'expected_added'; item: ExpectedItem }
  | { kind: 'expected_changed'; before: ExpectedItem; item: ExpectedItem }
  | { kind: 'expected_confirmed'; item: ExpectedItem; entry: FinanceEntry }
  | { kind: 'expected_dropped'; item: ExpectedItem }
  | { kind: 'usual_set'; before: UsualSpending | null; item: UsualSpending }
  | { kind: 'usual_removed'; item: UsualSpending }
  | { kind: 'note_added'; note: FinanceNote }
  | { kind: 'note_removed'; note: FinanceNote }
  | { kind: 'balance_set'; balance: { id: string; date: string; amountCents: number } }
  | { kind: 'entry_changed'; before: FinanceEntry; entry: FinanceEntry }
  // `entryIds`: entries it already made this month; missing on older runners.
  | { kind: 'recurring_added'; item: RecurringItem; entryIds?: string[] }
  | { kind: 'recurring_changed'; before: RecurringItem; item: RecurringItem }
  // Recruiter (ADR-0022): a job position, checked by the runner and opened here…
  | { kind: 'position_requested'; role: string; seniority: string; skills: string[] }
  | { kind: 'position_opened'; positionId: string; title: string }
  // Project manager (ADR-0022): checked by the runner, carried out here (projects and the
  // team live in the simulation). Project and task start at once; repository and plan wait
  // for "Confirmar".
  | {
      kind: 'project_requested';
      name: string;
      client: string | null;
      repository: string | null;
      description: string;
    }
  | { kind: 'project_opened'; projectId: string; name: string; repository: string | null }
  | {
      kind: 'repo_requested';
      repoName: string;
      projectName: string;
      client: string | null;
      description: string;
    }
  | { kind: 'repo_created'; projectId: string; name: string; repository: string }
  | { kind: 'task_requested'; project: string; title: string; description: string }
  | { kind: 'task_started'; flowId: string; project: string; title: string }
  | { kind: 'plan_requested'; project: string; goal: string; budgetUsd: number }
  | { kind: 'plan_started'; planId: string; project: string; goal: string }
  // Done on the runner: he read the code (the answer is in his reply) or studies a repository.
  | { kind: 'code_answered'; repository: string; question: string; answer: string }
  | { kind: 'study_started'; repository: string }
  | { kind: 'rejected'; reason: string };

export interface TurnAnswer {
  turnId: string;
  runId: string;
  reply: string;
  proposals: CallProposal[];
  /** Missing on runners from before ADR-0021. */
  actions?: CallAction[];
  ms: number;
}

/**
 * The reply as MP3 (ElevenLabs, with the runner's key). Errors carry the runner's status:
 * 503 = no key, 402 = no credits.
 */
export async function fetchSpeech(
  base: string,
  token: string,
  body: { profileId: string; text: string },
  signal: AbortSignal,
): Promise<Blob> {
  const res = await fetch(`${base}/conversations/speech`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const detail = ((await res.json().catch(() => null)) as { error?: unknown } | null)?.error;
    throw new SpeechFetchError(
      typeof detail === 'string' ? detail : `o runner respondeu ${res.status}`,
      res.status,
    );
  }
  return res.blob();
}

export class SpeechFetchError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** One turn of a call. Aborting the signal hangs up the request; the runner then cancels. */
export const sendTurn = (base: string, token: string, body: TurnBody, signal?: AbortSignal) =>
  call<TurnAnswer>(base, '/conversations/turn', token, {
    method: 'POST',
    body,
    ...(signal ? { signal } : {}),
  });
