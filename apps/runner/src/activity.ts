import type { Flow, StepKind } from './flow/types.ts';
import type { Plan } from './plan/types.ts';
import type { Run, RunFloor, RunStatus, StoredEvent } from './types.ts';

/**
 * What each agent is doing now (ADR-0014 stage 4), for the avatars: one line per active run.
 * Only names, step and the last tool are exposed; never prompts, documents or tokens.
 */
export interface AgentActivity {
  employeeId: string;
  /** The 3rd floor makes videos (ADR-0025), not repository runs. */
  floorId: RunFloor;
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
  DESIGN: 'Design de UI/UX',
  DESIGN_REVIEW: 'Revisão do design',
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
  plans: readonly Plan[] = [],
): AgentActivity[] {
  // Keyed by run id; a step whose run id is not saved yet (just submitted) by employee id.
  const planOf = new Map<string, string>();
  for (const p of plans) {
    for (const s of p.planning) {
      if (s.status !== 'RUNNING') continue;
      planOf.set(s.runId ?? p.request.team.PRODUCT_OWNER.employeeId, p.request.goal);
    }
  }
  const stepOf = new Map<string, { kind: StepKind; title: string }>();
  for (const f of flows) {
    for (const s of f.steps) {
      if (s.status !== 'RUNNING' || !s.role) continue;
      const key = s.runId ?? f.request.team[s.role]?.employeeId;
      if (!key) continue;
      stepOf.set(key, { kind: s.kind, title: f.request.title });
    }
  }
  return (
    runs
      // The content house shows its own steps (`ContentManager.activity`).
      .filter((r) => ACTIVE.includes(r.status) && r.request.floorId !== 'floor.3')
      .map((r) => {
        const who = r.request.employeeId;
        const step = stepOf.get(r.id) ?? stepOf.get(who);
        const goal = planOf.get(r.id) ?? planOf.get(who);
        const summary = step
          ? `${STEP_LABEL[step.kind]} · ${step.title}`
          : goal
            ? `Planejando · ${goal.replace(/\s+/g, ' ')}`
            : (r.request.label ??
              (r.request.repository ? `Tarefa em ${r.request.repository}` : 'Trabalhando'));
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
      .sort((a, b) => (a.since < b.since ? -1 : 1))
  );
}
