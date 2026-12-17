import { INITIAL_LAYOUT, SimulationEngine, seedCompany } from '@empresa/core';
import { describe, expect, it } from 'vitest';
import { presenceOf } from './presence.ts';

describe('presence label (team list)', () => {
  it('says in words what each person is doing; agents work only on real work', () => {
    const engine = new SimulationEngine({ layout: INITIAL_LAYOUT, seed: 'p', behaviors: [] });
    seedCompany(engine);
    const find = (name: string) =>
      Object.values(engine.getState().employees).find((e) => e.name === name);
    const natalia = find('Natália Freitas');
    if (!natalia) throw new Error('missing');
    expect(presenceOf({ ...natalia, status: 'WORKING' })).toEqual({
      label: 'Parado',
      working: false,
      detail: null,
    });
    engine.dispatch({
      type: 'SetAgentActivity',
      employeeId: natalia.id,
      summary: 'Implementação · Gorjeta',
    });
    expect(presenceOf(find('Natália Freitas') ?? natalia)).toEqual({
      label: 'Trabalhando',
      working: true,
      detail: 'Implementação · Gorjeta',
    });
    const human = Object.values(engine.getState().employees).find((e) => !e.agent);
    if (!human) throw new Error('missing');
    expect(presenceOf({ ...human, status: 'FOCUSED' }).label).toBe('Trabalhando');
    expect(presenceOf({ ...human, status: 'WALKING' }).label).toBe('Andando');
    expect(presenceOf({ ...human, status: 'IN_MEETING' }).label).toBe('Em reunião');
    expect(presenceOf({ ...human, status: 'ON_BREAK' }).label).toBe('Pausa');
    expect(presenceOf({ ...human, status: 'OFFLINE' }).label).toBe('Fora');
    expect(presenceOf({ ...human, status: 'AVAILABLE' }).label).toBe('Parado');
  });
});
