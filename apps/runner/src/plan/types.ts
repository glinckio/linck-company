import type { FlowTeam, Pipeline, TeamMember } from '../flow/types.ts';
import type { Floor } from '../types.ts';

/**
 * A project plan (ADR-0016): the director states a goal; the product owner breaks it into
 * small steps; the director approves the list once; each step then runs as a team flow
 * (with its own architecture approval) and ends in one pull request. The next step starts
 * only after the director merges the previous PR. A spending limit pauses the plan.
 */
export interface PlanRequest {
  floorId: Floor;
  repository: string;
  projectId: string;
  projectName: string;
  /** What the director wants, in his words. */
  goal: string;
  /** Estimated US$ (Claude Code's API-price estimate) the plan may spend before pausing. */
  budgetUsd: number;
  baseBranch?: string;
  setupCommand?: string;
  testCommand?: string;
  /** Pipeline of its flows (ADR-0021); plans from before it run `classic`. */
  pipeline?: Pipeline;
  /**
   * `epics` (ADR-0023): each step is an epic the tech lead breaks into small tasks, one PR
   * each. Missing (plans from before): `steps`, one flow and one PR per step.
   */
  mode?: 'steps' | 'epics';
  team: FlowTeam;
}

export const PLAN_STATUSES = [
  'PLANNING',
  'AWAITING_APPROVAL',
  'RUNNING',
  'PAUSED',
  'SUCCEEDED',
  'CANCELLED',
] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];
export const FINAL_PLAN_STATUSES: readonly PlanStatus[] = ['SUCCEEDED', 'CANCELLED'];

export const ITEM_STATUSES = [
  'PENDING',
  // Epics only (ADR-0023): the tech lead is breaking it; then it waits for the director.
  'BREAKDOWN',
  'AWAITING_APPROVAL',
  'IN_PROGRESS',
  'WAITING_MERGE',
  'DONE',
  'SKIPPED',
] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

export interface PlanItem {
  id: string;
  title: string;
  description: string;
  status: ItemStatus;
  /** The team flow doing this step (a retry keeps the same flow). */
  flowId: string | null;
  pullRequestUrl: string | null;
  pullRequestNumber: number | null;
  startedAt: string | null;
  finishedAt: string | null;
  /** Epics (ADR-0023): the tech lead's runs (architecture + tasks); a revision runs again. */
  breakdown?: PlanningStep[];
  /** Epics: the small tasks, one PR each. */
  tasks?: EpicTask[];
  /** Epics: when the director approved the architecture and the tasks. */
  epicApprovedAt?: string | null;
  /** Epics: the director's notes to the tech lead. */
  feedback?: Array<{ at: string; text: string }>;
}

export const TASK_STATUSES = [
  'PENDING',
  'IN_PROGRESS',
  'WAITING_MERGE',
  'DONE',
  'SKIPPED',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** One small task of an epic: one team flow, one pull request (ADR-0023). */
export interface EpicTask {
  id: string;
  title: string;
  description: string;
  /** Tasks of the same epic that must be merged before this one starts. */
  dependsOn: string[];
  /** Changes screens: the 1st floor's designers go through it. */
  ui: boolean;
  status: TaskStatus;
  /** The developer doing it. */
  assignee: TeamMember | null;
  flowId: string | null;
  pullRequestUrl: string | null;
  pullRequestNumber: number | null;
  startedAt: string | null;
  finishedAt: string | null;
}

/** One planning run of the product owner (a revision runs it again). */
export interface PlanningStep {
  runId: string | null;
  agentName: string;
  status: 'RUNNING' | 'DONE' | 'FAILED' | 'CANCELLED';
  startedAt: string;
  finishedAt: string | null;
  /** The product owner's plan (Markdown), without the JSON list. */
  document: string | null;
}

export interface Plan {
  id: string;
  request: PlanRequest;
  status: PlanStatus;
  items: PlanItem[];
  planning: PlanningStep[];
  /** Director's notes on the plan, newest last. */
  feedback: Array<{ at: string; text: string }>;
  approvedAt: string | null;
  /** Estimated US$ of every run of this plan (planning and steps). */
  spentUsd: number;
  /** Why the plan is paused (or why planning failed). */
  error: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

export const MAX_PLAN_ITEMS = 15;
