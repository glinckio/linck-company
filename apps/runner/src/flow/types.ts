import type { Floor } from '../types.ts';

/**
 * The spec's flow (ADR-0014, stage 3): one task goes PO → Architect → director approval →
 * Tech Lead → Developer → QA → Reviewer → pull request. Each step is one `claude -p` run;
 * the documents stay in the runner and go into the PR description.
 */
export const FLOW_ROLES = [
  'PRODUCT_OWNER',
  'SOFTWARE_ARCHITECT',
  'TECH_LEAD',
  'FULLSTACK_DEVELOPER',
  'QA_ENGINEER',
  'CODE_REVIEWER',
] as const;
export type FlowRole = (typeof FLOW_ROLES)[number];

export interface TeamMember {
  employeeId: string;
  agentName: string;
}

export interface FlowRequest {
  floorId: Floor;
  repository: string;
  /** Simulation project this task belongs to (the app lists flows per project). */
  projectId: string;
  projectName: string;
  title: string;
  description: string;
  /** Branch the PR targets. Default: the repository's default branch. */
  baseBranch?: string;
  /** Installs dependencies, e.g. `npm ci`. Developer and QA may run it. */
  setupCommand?: string;
  /** Runs the tests, e.g. `npm test`. Developer and QA may run it. */
  testCommand?: string;
  /** Who plays each role (the floor's agent team). */
  team: Record<FlowRole, TeamMember>;
}

export const PHASES = [
  'REQUIREMENTS',
  'ARCHITECTURE',
  'AWAITING_APPROVAL',
  'PLAN',
  'IMPLEMENTATION',
  'QA',
  'REVIEW',
  'PULL_REQUEST',
  'DONE',
] as const;
export type Phase = (typeof PHASES)[number];

export const FLOW_STATUSES = [
  'RUNNING',
  'AWAITING_APPROVAL',
  'SUCCEEDED',
  'FAILED',
  'CANCELLED',
] as const;
export type FlowStatus = (typeof FLOW_STATUSES)[number];
export const FINAL_FLOW_STATUSES: readonly FlowStatus[] = ['SUCCEEDED', 'FAILED', 'CANCELLED'];

export type StepKind = Exclude<Phase, 'AWAITING_APPROVAL' | 'DONE'>;
export type Verdict = 'APPROVED' | 'CHANGES';

export interface FlowStep {
  kind: StepKind;
  role: FlowRole | null;
  agentName: string | null;
  /** 1 on the first pass; the developer, QA and reviewer may go again on rework. */
  attempt: number;
  status: 'RUNNING' | 'DONE' | 'FAILED' | 'CANCELLED';
  runId: string | null;
  startedAt: string;
  finishedAt: string | null;
  /** The role's deliverable (Markdown): its final message. */
  document: string | null;
  /** QA and review only. */
  verdict: Verdict | null;
  note: string | null;
}

export interface Flow {
  id: string;
  request: FlowRequest;
  branch: string;
  status: FlowStatus;
  phase: Phase;
  steps: FlowStep[];
  /** Director's notes on the architecture, newest last. */
  feedback: Array<{ at: string; text: string }>;
  approvedAt: string | null;
  /** Times QA or review sent the work back to the developer (max 2). */
  reworks: number;
  /** Commits the developer pushed on the work branch, all attempts. */
  commits: number;
  pullRequestUrl: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}
