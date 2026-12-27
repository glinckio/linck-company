import type { Floor } from '../types.ts';

/**
 * The spec's flow (ADR-0014, stage 3): one task goes PO → Architect → director approval →
 * Tech Lead → Developer → QA → Reviewer → pull request. Each step is one `claude -p` run;
 * the documents stay in the runner and go into the PR description. The 1st floor runs the
 * "product" pipeline instead (ADR-0021, see `pipeline.ts`): no architect, QA or code reviewer;
 * a UI/UX designer and a design reviewer; the tech lead designs, plans and reviews.
 */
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
  /** Steps and roles (ADR-0021). Missing on flows from before it: `classic`. */
  pipeline?: Pipeline;
  /** Who plays each role of the pipeline (the floor's agent team). */
  team: FlowTeam;
  /**
   * A task of a plan's epic (ADR-0023): requirements and architecture come approved from the
   * epic, so the flow starts at the design (screens) or the plan and never waits for approval.
   */
  epic?: {
    planId: string;
    itemId: string;
    taskId: string;
    title: string;
    requirements: string;
    architecture: string;
    design: boolean;
  };
}

/** Every pipeline starts with the product owner; the other roles depend on it. */
export type FlowTeam = Partial<Record<FlowRole, TeamMember>> & { PRODUCT_OWNER: TeamMember };

export const PIPELINES = ['classic', 'product'] as const;
export type Pipeline = (typeof PIPELINES)[number];

export const PHASES = [
  'REQUIREMENTS',
  'ARCHITECTURE',
  'AWAITING_APPROVAL',
  'DESIGN',
  'DESIGN_REVIEW',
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
  /** Verdict steps only (QA, review, design review). */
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
