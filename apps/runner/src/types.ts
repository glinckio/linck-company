/**
 * Shapes shared by the runner's HTTP API, its store and the engines. Plain JSON: a run is
 * persisted as-is and sent to the web app as-is.
 */

export const FLOORS = ['floor.1', 'floor.2'] as const;
export type Floor = (typeof FLOORS)[number];
/** Where a run is shown and accounted: the 3rd floor (ADR-0025) has no GitHub account. */
export type RunFloor = Floor | 'floor.3';

/** What the web app asks for: one agent (one role) working once on one repository. */
export interface RunRequest {
  floorId: RunFloor;
  /**
   * GitHub `owner/name`. Must belong to the floor's GitHub account (its token). `null` for work
   * without code (the accountant's analysis): the run gets an empty folder with `files`.
   */
  repository: string | null;
  /** Files of a run without repository (name → content). Names are plain file names. */
  files?: Record<string, string>;
  /** Pictures copied into that folder (name → path on the runner's disk). Never from HTTP. */
  images?: Record<string, string>;
  /** Bubble line when the run is not a team step, e.g. "Análise financeira do mês". */
  label?: string;
  /** Employee id in the simulation (the avatar that shows this run). */
  employeeId: string;
  /** Display name used as the git author, e.g. "Natália Freitas". */
  agentName: string;
  /** Role label, e.g. "FULLSTACK_DEVELOPER". */
  role: string;
  /** Task for the agent. */
  prompt: string;
  /** Role instructions appended to Claude Code's own system prompt. */
  systemPrompt?: string;
  /** Tools the agent may use without asking (permission rule syntax). */
  allowedTools: string[];
  /** Work branch; must start with `agents/`. Default: `agents/<runId>`. */
  branch?: string;
  /** Branch to start from when `branch` does not exist yet. Default: the repo's default. */
  baseBranch?: string;
  /** Push the work branch when the agent made commits. Never pushes anything else. */
  push?: boolean;
  model?: string;
  /** Set by the runner itself (never read from a request body). */
  effort?: 'low' | 'medium' | 'high';
  timeoutMinutes?: number;
  /**
   * Conversations with the director (ADR-0020): prompt, files and the agent's text stay in
   * memory only. The run on disk keeps who/when/tokens, never what was said.
   */
  ephemeral?: boolean;
}

export const RUN_STATUSES = [
  'QUEUED',
  'PREPARING',
  'RUNNING',
  'SUCCEEDED',
  'FAILED',
  'CANCELLED',
  'TIMED_OUT',
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const FINAL_STATUSES: readonly RunStatus[] = [
  'SUCCEEDED',
  'FAILED',
  'CANCELLED',
  'TIMED_OUT',
];

/** Token counts of one run (whole tree: main loop and subagents). */
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
}

/** Per-model share of a run, as Claude Code reports it. `costUsd` is an API-price estimate. */
export interface ModelSpend extends TokenUsage {
  costUsd: number;
}

export interface RunResult {
  /** Final text of the agent. */
  summary: string;
  /** Client-side estimate reported by Claude Code (subscription runs are not billed by it). */
  costUsd: number | null;
  numTurns: number | null;
  sessionId: string | null;
  /** Commits the agent added on the work branch. */
  commits: number;
  /** Branch pushed to GitHub, when it was. */
  pushedBranch: string | null;
  /** Tool calls the agent was not allowed to make. */
  deniedTools: string[];
  /** Tokens of the run; null when the engine reported none (crash, cancel). */
  usage?: TokenUsage | null;
  /** Tokens and estimated cost per model. */
  models?: Record<string, ModelSpend>;
}

export interface Run {
  id: string;
  request: RunRequest;
  branch: string;
  status: RunStatus;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  result: RunResult | null;
  error: string | null;
}

/** What the agent is doing, in a form the avatar and the panel can show. */
export type AgentEvent =
  | { kind: 'status'; status: RunStatus; note?: string }
  | { kind: 'started'; model: string | null; sessionId: string | null }
  | { kind: 'text'; text: string }
  | { kind: 'tool'; name: string; detail: string }
  | { kind: 'tool_result'; isError: boolean }
  | { kind: 'retry'; attempt: number; error: string }
  | { kind: 'log'; text: string };

export interface StoredEvent {
  seq: number;
  at: string;
  event: AgentEvent;
}
