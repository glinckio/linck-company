import { validateFlowRequest } from '../flow/validate.ts';
import type { PlanRequest } from './types.ts';

export type PlanValidation = { ok: true; value: PlanRequest } | { ok: false; error: string };

export const MAX_BUDGET_USD = 1000;

export function isValidBudget(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= MAX_BUDGET_USD;
}

/** Checks an untrusted JSON body. Same project/team/commands rules as a team task. Never throws. */
export function validatePlanRequest(body: unknown): PlanValidation {
  if (typeof body !== 'object' || body === null) return { ok: false, error: 'corpo inválido' };
  const b = body as Record<string, unknown>;
  if (typeof b.goal !== 'string' || !b.goal.trim() || b.goal.length > 5000) {
    return { ok: false, error: 'campo inválido: goal' };
  }
  if (!isValidBudget(b.budgetUsd)) return { ok: false, error: 'campo inválido: budgetUsd' };
  const flow = validateFlowRequest({ ...b, title: 'plano', description: b.goal });
  if (!flow.ok) return flow;
  const { title: _t, description: _d, ...rest } = flow.value;
  // New plans run as epics with small tasks (ADR-0023).
  return {
    ok: true,
    value: { ...rest, goal: b.goal.trim(), budgetUsd: b.budgetUsd, mode: 'epics' },
  };
}
