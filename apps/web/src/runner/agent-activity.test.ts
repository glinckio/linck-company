import { INITIAL_LAYOUT, SimulationEngine, seedCompany } from '@empresa/core';
import { describe, expect, it } from 'vitest';
import { activityCommands } from './activity-commands.ts';
import type { AgentActivityLine } from './runner-api.ts';

function company() {
  const engine = new SimulationEngine({ layout: INITIAL_LAYOUT, seed: 'a', behaviors: [] });
  seedCompany(engine);
  return engine;
}

const line = (employeeId: string, summary: string): AgentActivityLine => ({
  employeeId,
  floorId: 'floor.1',
  agentName: 'x',
  role: 'PRODUCT_OWNER',
  runId: 'run_1',
  status: 'RUNNING',
  summary,
  detail: 'Read · README.md',
  since: '2026-12-16T10:00:00Z',
});

describe('agent activity sync (ADR-0014 stage 4)', () => {
  it('marks only the reported agents busy, and only when something changed', () => {
    const engine = company();
    const people = () => Object.values(engine.getState().employees);
    const bruno = people().find((e) => e.name === 'Bruno Carvalho')?.id ?? '';
    const human = people().find((e) => !e.agent)?.id ?? '';
    const first = activityCommands(people(), [
      line(bruno, 'Requisitos · Gorjeta'),
      line(human, 'nunca'),
    ]);
    expect(first).toEqual([
      { type: 'SetAgentActivity', employeeId: bruno, summary: 'Requisitos · Gorjeta' },
    ]);
    for (const c of first) expect(engine.dispatch(c).ok).toBe(true);
    expect(activityCommands(people(), [line(bruno, 'Requisitos · Gorjeta')])).toEqual([]);
    // Runner says nobody works (or is gone): everyone goes back to idle.
    expect(activityCommands(people(), null)).toEqual([
      { type: 'SetAgentActivity', employeeId: bruno, summary: null },
    ]);
  });
});
