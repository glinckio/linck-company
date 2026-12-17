import type { DeepReadonly, Employee, FloorId } from '@empresa/core';
import { floorOfWorkstation } from '../world3d/floors.ts';
import {
  FLOW_ROLES,
  type Flow,
  type FlowRole,
  type FlowStatus,
  type NewFlow,
  type Plan,
  type PlanItemStatus,
  type PlanStatus,
} from './runner-api.ts';

/**
 * The floor's agent team for a flow (ADR-0014): one AI employee per role, sitting on that floor.
 * Returns the missing roles when the team is incomplete.
 */
export function teamFor(
  employees: readonly DeepReadonly<Employee>[],
  floor: FloorId,
): { team: NewFlow['team'] } | { missing: FlowRole[] } {
  const team: Partial<NewFlow['team']> = {};
  const missing: FlowRole[] = [];
  for (const role of FLOW_ROLES) {
    const who = employees.find(
      (e) =>
        e.agent !== null &&
        e.role === role &&
        !e.departing &&
        floorOfWorkstation(e.workstationId) === floor,
    );
    if (who) team[role] = { employeeId: who.id, agentName: who.name };
    else missing.push(role);
  }
  return missing.length > 0 ? { missing } : { team: team as NewFlow['team'] };
}

export const ACTIVE_FLOW: readonly FlowStatus[] = ['RUNNING', 'AWAITING_APPROVAL'];

export const isActiveFlow = (f: Flow) => ACTIVE_FLOW.includes(f.status);

export const FLOW_STATUS_LABEL: Record<FlowStatus, string> = {
  RUNNING: 'Em andamento',
  AWAITING_APPROVAL: 'Aguardando sua aprovação',
  SUCCEEDED: 'PR aberto',
  FAILED: 'Parou',
  CANCELLED: 'Cancelada',
};

export const STEP_LABEL: Record<Flow['steps'][number]['kind'], string> = {
  REQUIREMENTS: 'Requisitos',
  ARCHITECTURE: 'Arquitetura',
  PLAN: 'Plano técnico',
  IMPLEMENTATION: 'Implementação',
  QA: 'Testes (QA)',
  REVIEW: 'Revisão de código',
  PULL_REQUEST: 'Pull request',
};

/** The architecture document waiting for the director (latest architecture step). */
export function pendingArchitecture(flow: Flow): string | null {
  if (flow.status !== 'AWAITING_APPROVAL') return null;
  const arch = flow.steps.filter((s) => s.kind === 'ARCHITECTURE').at(-1);
  return arch?.document ?? null;
}

export type TeamTone = 'working' | 'attention' | 'error' | 'done' | 'idle';

/** One line for a project card: what its agent team is doing (latest task first). */
export function teamLine(flows: readonly Flow[]): { tone: TeamTone; text: string } {
  const sorted = [...flows].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const current = sorted.find(isActiveFlow) ?? sorted[0];
  if (!current) return { tone: 'idle', text: 'Equipe parada' };
  if (current.status === 'AWAITING_APPROVAL') {
    return { tone: 'attention', text: `Aguardando sua aprovação · ${current.request.title}` };
  }
  if (current.status === 'RUNNING') {
    const step = current.steps.findLast((s) => s.status === 'RUNNING');
    const who = step?.agentName ? ` · ${step.agentName}` : '';
    return { tone: 'working', text: `${step ? STEP_LABEL[step.kind] : 'Começando'}${who}` };
  }
  if (current.status === 'FAILED')
    return { tone: 'error', text: `Parou · ${current.request.title}` };
  if (current.status === 'SUCCEEDED') {
    return { tone: 'done', text: `PR aberto · ${current.request.title}` };
  }
  return { tone: 'idle', text: 'Equipe parada' };
}

/** "18 s", "4 min", "1 h 5 min" between two ISO dates (end = now when still running). */
export function duration(start: string, end: string | null, now = Date.now()): string {
  const ms = Math.max(0, (end ? Date.parse(end) : now) - Date.parse(start));
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

// --- Project plans (ADR-0016) ----------------------------------------------------------------

export const PLAN_STATUS_LABEL: Record<PlanStatus, string> = {
  PLANNING: 'Planejando',
  AWAITING_APPROVAL: 'Aguardando sua aprovação',
  RUNNING: 'Em execução',
  PAUSED: 'Pausado',
  SUCCEEDED: 'Concluído',
  CANCELLED: 'Cancelado',
};

export const PLAN_ITEM_LABEL: Record<PlanItemStatus, string> = {
  PENDING: 'A fazer',
  IN_PROGRESS: 'Em andamento',
  WAITING_MERGE: 'Esperando seu merge',
  DONE: 'Feita',
  SKIPPED: 'Pulada',
};

export const isOpenPlan = (p: Plan) => p.status !== 'SUCCEEDED' && p.status !== 'CANCELLED';

/** The step a plan is on (first not done nor skipped) and its 1-based number. */
export function planCurrent(plan: Plan): { index: number; item: Plan['items'][number] } | null {
  const index = plan.items.findIndex((i) => i.status !== 'DONE' && i.status !== 'SKIPPED');
  const item = plan.items[index];
  return item ? { index, item } : null;
}

export const planDone = (plan: Plan) =>
  plan.items.filter((i) => i.status === 'DONE' || i.status === 'SKIPPED').length;

/** A step's label, read with its flow (a running step may wait for the architecture). */
export function itemLabel(item: Plan['items'][number], flow: Flow | undefined): string {
  if (item.status === 'IN_PROGRESS' && flow) {
    if (flow.status === 'AWAITING_APPROVAL') return 'Arquitetura espera você';
    if (flow.status === 'FAILED') return 'Parou';
    if (flow.status === 'CANCELLED') return 'Cancelada';
  }
  return PLAN_ITEM_LABEL[item.status];
}

/** One line for a project card about its open plan. */
export function planLine(plan: Plan, flows: readonly Flow[]): { tone: TeamTone; text: string } {
  if (plan.status === 'PLANNING')
    return { tone: 'working', text: 'Plano · PO escrevendo as etapas' };
  if (plan.status === 'AWAITING_APPROVAL') {
    return { tone: 'attention', text: 'Plano espera sua aprovação' };
  }
  if (plan.status === 'PAUSED')
    return { tone: 'error', text: `Plano pausado · ${plan.error ?? ''}` };
  if (plan.status === 'SUCCEEDED') return { tone: 'done', text: 'Plano concluído' };
  if (plan.status === 'CANCELLED') return { tone: 'idle', text: 'Plano cancelado' };
  const now = planCurrent(plan);
  if (!now) return { tone: 'done', text: 'Plano concluído' };
  const label = `Etapa ${now.index + 1}/${plan.items.length}`;
  if (now.item.status === 'WAITING_MERGE') {
    return {
      tone: 'attention',
      text: `${label} · PR #${now.item.pullRequestNumber ?? '?'} espera seu merge`,
    };
  }
  const flow = flows.find((f) => f.id === now.item.flowId);
  if (flow?.status === 'AWAITING_APPROVAL') {
    return { tone: 'attention', text: `${label} · arquitetura espera sua aprovação` };
  }
  const step = flow?.steps.findLast((s) => s.status === 'RUNNING');
  const who = step?.agentName ? ` · ${step.agentName}` : '';
  return {
    tone: 'working',
    text: `${label} · ${step ? STEP_LABEL[step.kind] : 'começando'}${who}`,
  };
}

/** Money as the accountant shows it: "US$ 1,25". */
export const usd = (n: number) =>
  `US$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A GitHub repository name from a project name: "Loja Virtual 2!" → "loja-virtual-2". */
export function repoSlug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 100);
}
