import { INITIAL_LAYOUT, SimulationEngine, seedCompany } from '@empresa/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type Flow,
  flowAction,
  listFlows,
  type Plan,
  type PlanItem,
  planAction,
  startFlow,
} from './runner-api.ts';
import {
  duration,
  itemLabel,
  pendingArchitecture,
  planCurrent,
  planDone,
  planLine,
  repoSlug,
  teamFor,
  teamLine,
  usd,
} from './team-flow.ts';

function company() {
  const engine = new SimulationEngine({ layout: INITIAL_LAYOUT, seed: 't', behaviors: [] });
  seedCompany(engine);
  return Object.values(engine.getState().employees);
}

describe('team for a flow (ADR-0014, ADR-0021)', () => {
  it('picks the agents each floor pipeline needs, never crossing floors', () => {
    const people = company();
    const one = teamFor(people, 'floor.1');
    const two = teamFor(people, 'floor.2');
    if (!('team' in one) || !('team' in two)) throw new Error('team incomplete');
    expect(one.team.PRODUCT_OWNER?.agentName).toBe('Bruno Carvalho');
    expect(one.team.TECH_LEAD?.agentName).toBe('Igor Batista');
    expect(one.team.UI_DESIGNER?.agentName).toBe('Aline Moraes');
    expect(one.team.DESIGN_REVIEWER?.agentName).toBe('Gustavo Reis');
    expect(one.team.CODE_REVIEWER).toBeUndefined();
    expect(two.team.PRODUCT_OWNER?.agentName).toBe('Vinícius Ramos');
    expect(two.team.CODE_REVIEWER?.agentName).toBe('Patrícia Lemos');
    const ids1 = Object.values(one.team).map((m) => m?.employeeId);
    const ids2 = Object.values(two.team).map((m) => m?.employeeId);
    expect(new Set([...ids1, ...ids2]).size).toBe(11);
  });

  it('names the missing roles', () => {
    const people = company().filter((e) => e.role !== 'QA_ENGINEER' && e.role !== 'UI_DESIGNER');
    expect(teamFor(people, 'floor.1')).toEqual({ missing: ['UI_DESIGNER'] });
    expect(teamFor(people, 'floor.2')).toEqual({ missing: ['QA_ENGINEER'] });
  });
});

const FLOW = {
  id: 'flow_1',
  request: { projectId: 'p1', title: 'T', description: 'D', floorId: 'floor.1' },
  branch: 'agents/flow_1',
  status: 'AWAITING_APPROVAL',
  steps: [
    {
      kind: 'ARCHITECTURE',
      role: 'SOFTWARE_ARCHITECT',
      agentName: 'Fernanda Rocha',
      attempt: 1,
      status: 'DONE',
      runId: 'run_1',
      startedAt: '2026-12-16T10:00:00Z',
      finishedAt: '2026-12-16T10:02:00Z',
      document: '# Arquitetura',
      verdict: null,
      note: null,
    },
  ],
  feedback: [],
  reworks: 0,
  pullRequestUrl: null,
  error: null,
  createdAt: '2026-12-16T10:00:00Z',
} satisfies Flow;

describe('flow client', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows the architecture only while awaiting approval', () => {
    expect(pendingArchitecture(FLOW)).toBe('# Arquitetura');
    expect(pendingArchitecture({ ...FLOW, status: 'RUNNING' })).toBeNull();
  });

  it('sends the token, JSON bodies and surfaces runner errors', async () => {
    const seen: Array<{ url: string; method: string; auth: string | null; body: unknown }> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const headers = new Headers(init.headers);
      seen.push({
        url,
        method: init.method ?? 'GET',
        auth: headers.get('authorization'),
        body: init.body ? JSON.parse(String(init.body)) : null,
      });
      if (url.endsWith('/revise')) {
        return new Response(JSON.stringify({ error: 'o fluxo não espera aprovação' }), {
          status: 409,
        });
      }
      if (url.includes('/flows?')) return new Response(JSON.stringify({ flows: [FLOW] }));
      return new Response(JSON.stringify({ flow: FLOW }), { status: 202 });
    });
    const base = 'http://127.0.0.1:8787';
    expect(await listFlows(base, 'tok', 'p 1')).toHaveLength(1);
    await startFlow(base, 'tok', {
      floorId: 'floor.1',
      repository: 'o/r',
      projectId: 'p1',
      projectName: 'P',
      title: 'T',
      description: 'D',
      team: {} as never,
    });
    await flowAction(base, 'tok', 'flow_1', 'approve');
    await expect(flowAction(base, 'tok', 'flow_1', 'revise', 'mais')).rejects.toThrow(
      'Runner: o fluxo não espera aprovação.',
    );
    expect(seen.map((s) => `${s.method} ${s.url}`)).toEqual([
      `GET ${base}/flows?projectId=p%201&limit=200`,
      `POST ${base}/flows`,
      `POST ${base}/flows/flow_1/approve`,
      `POST ${base}/flows/flow_1/revise`,
    ]);
    expect(seen.every((s) => s.auth === 'Bearer tok')).toBe(true);
    expect(seen[2]?.body).toBeNull();
    expect(seen[3]?.body).toEqual({ comment: 'mais' });
  });
});

describe('project card line', () => {
  it('shows the moving task first, then the latest result', () => {
    const running = {
      ...FLOW,
      id: 'b',
      status: 'RUNNING',
      createdAt: '2026-12-16T09:00:00Z',
      steps: [
        {
          ...FLOW.steps[0],
          kind: 'IMPLEMENTATION',
          status: 'RUNNING',
          agentName: 'Natália Freitas',
        },
      ],
    } as Flow;
    const done = {
      ...FLOW,
      id: 'c',
      status: 'SUCCEEDED',
      createdAt: '2026-12-16T11:00:00Z',
    } as Flow;
    expect(teamLine([])).toEqual({ tone: 'idle', text: 'Equipe parada' });
    expect(teamLine([done, running])).toEqual({
      tone: 'working',
      text: 'Implementação · Natália Freitas',
    });
    expect(teamLine([done])).toEqual({ tone: 'done', text: 'PR aberto · T' });
    expect(teamLine([FLOW]).tone).toBe('attention');
  });

  it('formats durations', () => {
    const t0 = '2026-12-16T10:00:00Z';
    expect(duration(t0, '2026-12-16T10:00:18Z')).toBe('18 s');
    expect(duration(t0, '2026-12-16T10:04:10Z')).toBe('4 min');
    expect(duration(t0, '2026-12-16T11:05:00Z')).toBe('1 h 5 min');
  });
});

describe('project plans (ADR-0016)', () => {
  const item = (status: PlanItem['status'], extra: Partial<PlanItem> = {}): PlanItem => ({
    id: `i_${status}`,
    title: status,
    description: 'd',
    status,
    flowId: null,
    pullRequestUrl: null,
    pullRequestNumber: null,
    startedAt: null,
    finishedAt: null,
    ...extra,
  });
  const plan = (status: Plan['status'], items: PlanItem[], error: string | null = null) =>
    ({
      id: 'plan_1',
      request: {
        floorId: 'floor.1',
        repository: 'acme/loja',
        projectId: 'p1',
        projectName: 'Loja',
        goal: 'v1',
        budgetUsd: 5,
      },
      status,
      items,
      planning: [],
      feedback: [],
      approvedAt: null,
      spentUsd: 0,
      error,
      createdAt: '2026-12-16T10:00:00Z',
      finishedAt: null,
    }) satisfies Plan;

  it('tells the card what the plan waits for', () => {
    expect(planLine(plan('PLANNING', []), []).tone).toBe('working');
    expect(planLine(plan('AWAITING_APPROVAL', [item('PENDING')]), []).text).toBe(
      'Plano espera sua aprovação',
    );
    const waiting = plan('RUNNING', [
      item('DONE'),
      item('WAITING_MERGE', { pullRequestNumber: 3 }),
      item('PENDING'),
    ]);
    expect(planLine(waiting, [])).toEqual({
      tone: 'attention',
      text: 'Etapa 2/3 · PR #3 espera seu merge',
    });
    const arch = plan('RUNNING', [item('IN_PROGRESS', { flowId: 'flow_1' })]);
    expect(planLine(arch, [FLOW]).text).toBe('Etapa 1/1 · arquitetura espera sua aprovação');
    expect(itemLabel(arch.items[0] as PlanItem, FLOW)).toBe('Arquitetura espera você');
    expect(planLine(plan('PAUSED', [item('PENDING')], 'limite atingido'), []).text).toBe(
      'Plano pausado · limite atingido',
    );
  });

  it('counts done and skipped steps and finds the current one', () => {
    const p = plan('RUNNING', [item('DONE'), item('SKIPPED'), item('PENDING')]);
    expect(planDone(p)).toBe(2);
    expect(planCurrent(p)?.index).toBe(2);
    expect(planCurrent(plan('SUCCEEDED', [item('DONE')]))).toBeNull();
    expect(usd(1.5)).toBe('US$ 1,50');
  });

  it('posts plan actions with their bodies', async () => {
    const fetch = vi.fn(
      async () => new Response(JSON.stringify({ plan: plan('RUNNING', []) }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetch);
    await planAction('http://r', 'tok', 'plan_1', { action: 'budget', budgetUsd: 9 });
    await planAction('http://r', 'tok', 'plan_1', { action: 'approve' });
    const calls = fetch.mock.calls as unknown as Array<[string, RequestInit]>;
    expect(calls[0]?.[0]).toBe('http://r/plans/plan_1/budget');
    expect(calls[0]?.[1].body).toBe('{"budgetUsd":9}');
    expect(calls[1]?.[0]).toBe('http://r/plans/plan_1/approve');
    expect(calls[1]?.[1].body).toBeUndefined();
  });
});

describe('new repository name (ADR-0017)', () => {
  it('turns a project name into a GitHub-safe name', () => {
    expect(repoSlug('Loja Virtual 2!')).toBe('loja-virtual-2');
    expect(repoSlug('Padaria Pão Quente')).toBe('padaria-pao-quente');
    expect(repoSlug('  ..app.  ')).toBe('app');
    expect(repoSlug('')).toBe('');
  });
});
