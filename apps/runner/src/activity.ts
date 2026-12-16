import type { Flow, StepKind } from './flow/types.ts';
import type { Floor, Run, RunStatus, StoredEvent } from './types.ts';

/**
 * What each agent is doing now (ADR-0014 stage 4), for the avatars: one line per active run.
 * Only names, step and the last tool are exposed; never prompts, documents or tokens.
 */
export interface AgentActivity {
  employeeId: string;
  floorId: Floor;
  agentName: string;
  role: string;
  runId: string;
  status: RunStatus;
  /** Bubble line, e.g. "Implementação · Página de contato". */
  summary: string;
  /** Last tool the agent used, e.g. "Edit · src/tip.js". */
  detail: string | null;
  since: string;
}

const ACTIVE: readonly RunStatus[] = ['QUEUED', 'PREPARING', 'RUNNING'];

const STEP_LABEL: Record<StepKind, string> = {
  REQUIREMENTS: 'Requisitos',
  ARCHITECTURE: 'Arquitetura',
  PLAN: 'Plano técnico',
  IMPLEMENTATION: 'Implementação',
  QA: 'Testes',
  REVIEW: 'Revisão de código',
  PULL_REQUEST: 'Pull request',
};

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

function lastTool(events: readonly StoredEvent[]): string | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]?.event;
    if (e?.kind === 'tool') {
      const detail = e.detail.replace(/\s+/g, ' ').trim();
      return clip(detail ? `${e.name} · ${detail}` : e.name, 80);
    }
  }
  return null;
}

export function buildActivity(
  runs: readonly Run[],
  flows: readonly Flow[],
  eventsOf: (runId: string) => readonly StoredEvent[],
): AgentActivity[] {
  const stepOf = new Map<string, { kind: StepKind; title: string }>();
  for (const f of flows) {
    for (const s of f.steps) {
      if (s.runId && s.status === 'RUNNING') {
        stepOf.set(s.runId, { kind: s.kind, title: f.request.title });
      }
    }
  }
  return runs
    .filter((r) => ACTIVE.includes(r.status))
    .map((r) => {
      const step = stepOf.get(r.id);
      const summary = step
        ? `${STEP_LABEL[step.kind]} · ${step.title}`
        : `Tarefa em ${r.request.repository}`;
      return {
        employeeId: r.request.employeeId,
        floorId: r.request.floorId,
        agentName: r.request.agentName,
        role: r.request.role,
        runId: r.id,
        status: r.status,
        summary: clip(summary, 120),
        detail: lastTool(eventsOf(r.id)),
        since: r.startedAt ?? r.createdAt,
      };
    })
    .sort((a, b) => (a.since < b.since ? -1 : 1));
}
