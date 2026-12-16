import type { DeepReadonly, Employee, FloorId } from '@empresa/core';
import { floorOfWorkstation } from '../world3d/floors.ts';
import {
  FLOW_ROLES,
  type Flow,
  type FlowRole,
  type FlowStatus,
  type NewFlow,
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
