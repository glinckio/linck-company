import { INITIAL_LAYOUT, SimulationEngine, seedCompany } from '@empresa/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Flow, flowAction, listFlows, startFlow } from './runner-api.ts';
import { pendingArchitecture, teamFor } from './team-flow.ts';

function company() {
  const engine = new SimulationEngine({ layout: INITIAL_LAYOUT, seed: 't', behaviors: [] });
  seedCompany(engine);
  return Object.values(engine.getState().employees);
}

describe('team for a flow (ADR-0014)', () => {
  it('picks the six agents of each floor, never crossing floors', () => {
    const people = company();
    const one = teamFor(people, 'floor.1');
    const two = teamFor(people, 'floor.2');
    if (!('team' in one) || !('team' in two)) throw new Error('team incomplete');
    expect(one.team.PRODUCT_OWNER.agentName).toBe('Bruno Carvalho');
    expect(one.team.CODE_REVIEWER.agentName).toBe('Renata Dias');
    expect(two.team.PRODUCT_OWNER.agentName).toBe('Vinícius Ramos');
    const ids1 = Object.values(one.team).map((m) => m.employeeId);
    const ids2 = Object.values(two.team).map((m) => m.employeeId);
    expect(new Set([...ids1, ...ids2]).size).toBe(12);
  });

  it('names the missing roles', () => {
    const people = company().filter((e) => e.role !== 'QA_ENGINEER');
    expect(teamFor(people, 'floor.1')).toEqual({ missing: ['QA_ENGINEER'] });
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
      `GET ${base}/flows?projectId=p%201`,
      `POST ${base}/flows`,
      `POST ${base}/flows/flow_1/approve`,
      `POST ${base}/flows/flow_1/revise`,
    ]);
    expect(seen.every((s) => s.auth === 'Bearer tok')).toBe(true);
    expect(seen[2]?.body).toBeNull();
    expect(seen[3]?.body).toEqual({ comment: 'mais' });
  });
});
