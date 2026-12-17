import type { FlowRole, TeamMember } from '../flow/types.ts';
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
  team: Record<FlowRole, TeamMember>;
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
