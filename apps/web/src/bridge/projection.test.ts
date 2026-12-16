import { INITIAL_LAYOUT, SimulationEngine, seedDemoCompany } from '@empresa/core';
import { describe, expect, it } from 'vitest';
import { projectState } from './projection.ts';

describe('projectState', () => {
  const engine = new SimulationEngine({ layout: INITIAL_LAYOUT, seed: 'p', behaviors: [] });
  seedDemoCompany(engine);

  it('exposes company, clock and entities', () => {
    const view = projectState(engine.getState(), engine.revision, engine.recentEvents());
    expect(view.companyName).toBe('Forja Digital');
    expect(view.clockLabel).toBe('Dia 1 · 08:00');
    expect(view.employees).toHaveLength(14);
    expect(view.projects).toHaveLength(3);
    expect(view.agenda.length).toBeGreaterThan(0);
    expect(view.departments).toHaveLength(7);
  });

  it('returns newest events first and caps them', () => {
    const view = projectState(engine.getState(), engine.revision, engine.recentEvents(), 5);
    expect(view.recentEvents).toHaveLength(5);
    const seqs = view.recentEvents.map((e) => e.sequence);
    expect(seqs).toEqual([...seqs].sort((a, b) => b - a));
  });

  it('does not share mutable objects with the engine', () => {
    const view = projectState(engine.getState(), engine.revision, engine.recentEvents());
    const first = view.employees[0];
    const live = engine.getState().employees[first?.id ?? ''];
    expect(first).not.toBe(live);
    expect(first?.location).not.toBe(live?.location);
  });
});
