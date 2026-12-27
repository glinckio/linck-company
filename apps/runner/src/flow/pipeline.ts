import type { Floor } from '../types.ts';
import type { FlowRole, Phase, Pipeline, StepKind } from './types.ts';

/**
 * Which steps a flow goes through and who does each (ADR-0021).
 * - `classic` (2nd floor, and flows from before): PO → Architect → approval → Tech Lead (plan)
 *   → Dev → QA → Reviewer → PR.
 * - `product` (1st floor): PO → Tech Lead (architecture) → approval → UI/UX designer → design
 *   reviewer → Tech Lead (plan) → Dev → Tech Lead (code review) → PR.
 */
export type WorkKind = Exclude<StepKind, 'PULL_REQUEST'>;

export const pipelineOf = (floor: Floor): Pipeline => (floor === 'floor.1' ? 'product' : 'classic');

const ORDER: Record<Pipeline, readonly WorkKind[]> = {
  classic: ['REQUIREMENTS', 'ARCHITECTURE', 'PLAN', 'IMPLEMENTATION', 'QA', 'REVIEW'],
  product: [
    'REQUIREMENTS',
    'ARCHITECTURE',
    'DESIGN',
    'DESIGN_REVIEW',
    'PLAN',
    'IMPLEMENTATION',
    'REVIEW',
  ],
};

const ROLE: Record<Pipeline, Partial<Record<WorkKind, FlowRole>>> = {
  classic: {
    REQUIREMENTS: 'PRODUCT_OWNER',
    ARCHITECTURE: 'SOFTWARE_ARCHITECT',
    PLAN: 'TECH_LEAD',
    IMPLEMENTATION: 'FULLSTACK_DEVELOPER',
    QA: 'QA_ENGINEER',
    REVIEW: 'CODE_REVIEWER',
  },
  product: {
    REQUIREMENTS: 'PRODUCT_OWNER',
    ARCHITECTURE: 'TECH_LEAD',
    DESIGN: 'UI_DESIGNER',
    DESIGN_REVIEW: 'DESIGN_REVIEWER',
    PLAN: 'TECH_LEAD',
    IMPLEMENTATION: 'FULLSTACK_DEVELOPER',
    REVIEW: 'TECH_LEAD',
  },
};

export const stepsOf = (p: Pipeline) => ORDER[p];

export function roleFor(p: Pipeline, kind: WorkKind): FlowRole {
  const role = ROLE[p][kind];
  if (!role) throw new Error(`etapa ${kind} não existe no fluxo ${p}`);
  return role;
}

/** Roles a team needs for the pipeline (each once). */
export const rolesOf = (p: Pipeline): FlowRole[] => [
  ...new Set(ORDER[p].map((k) => roleFor(p, k))),
];

/** Steps that end with APROVADO / MUDANÇAS. */
export const VERDICT_KINDS: readonly WorkKind[] = ['QA', 'REVIEW', 'DESIGN_REVIEW'];

/** Where rejected work goes back to. */
export const reworkOf = (kind: WorkKind): WorkKind =>
  kind === 'DESIGN_REVIEW' ? 'DESIGN' : 'IMPLEMENTATION';

/** The phase after a finished (or approved) step; the architecture waits for the director. */
export function nextPhase(p: Pipeline, kind: WorkKind): Phase {
  if (kind === 'ARCHITECTURE') return 'AWAITING_APPROVAL';
  const order = ORDER[p];
  return order[order.indexOf(kind) + 1] ?? 'PULL_REQUEST';
}

/** Where a task of an approved epic starts (ADR-0023): screens first when it has UI. */
export function epicStart(p: Pipeline, design: boolean): Phase {
  if (p === 'product' && design) return 'DESIGN';
  return 'PLAN';
}

/** First step after the director approves the architecture. */
export const afterApproval = (p: Pipeline): Phase =>
  ORDER[p][ORDER[p].indexOf('ARCHITECTURE') + 1] ?? 'PULL_REQUEST';
