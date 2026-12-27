import type { DeepReadonly, Employee } from '@empresa/core';
import { INITIAL_LAYOUT, SimulationEngine, seedCompany } from '@empresa/core';
import { describe, expect, it } from 'vitest';
import { attentionItems } from './attention.ts';
import type { ContentCycle, ContentView } from './content-api.ts';
import { contentTeam, openCycle } from './content-store.ts';

const cycle = (id: string, status: ContentCycle['status']) => ({ id, status }) as ContentCycle;
const view = (...cycles: ContentCycle[]) => ({ cycles }) as ContentView;

describe('content house in the app (ADR-0025)', () => {
  it('a video holds the single slot until it is completed, rejected or cancelled', () => {
    expect(openCycle(null)).toBeNull();
    expect(openCycle(view(cycle('a', 'COMPLETED'), cycle('b', 'REJECTED')))).toBeNull();
    for (const s of ['AWAITING_APPROVAL', 'APPROVED', 'FAILED', 'PAUSED', 'BLOCKED'] as const) {
      expect(openCycle(view(cycle('a', 'CANCELLED'), cycle('b', s)))?.id).toBe('b');
    }
  });

  it('calls the director only when the video needs him', () => {
    const brief = { id: 'v', title: 'Closures', demo: false };
    const items = (status: ContentCycle['status']) =>
      attentionItems([], [], { ...brief, status }).map((i) => [i.kind, i.floorId, i.target.kind]);
    expect(items('AWAITING_APPROVAL')).toEqual([['video', 'floor.3', 'video']]);
    expect(items('BLOCKED')).toEqual([['paused', 'floor.3', 'video']]);
    expect(items('FAILED')).toEqual([['failed', 'floor.3', 'video']]);
    expect(items('SCRIPTING')).toEqual([]);
    expect(items('APPROVED')).toEqual([]);
    expect(attentionItems([], [])).toEqual([]);
  });

  it('finds the nine agents of the floor and names who is missing', () => {
    const engine = new SimulationEngine({ layout: INITIAL_LAYOUT, seed: 'content' });
    seedCompany(engine);
    const people = Object.values(engine.getState().employees) as DeepReadonly<Employee>[];
    const full = contentTeam(people);
    expect(full.missing).toEqual([]);
    expect(Object.keys(full.team)).toHaveLength(9);
    const without = contentTeam(people.filter((e) => e.role !== 'PUBLISHER'));
    expect(without.missing).toEqual(['PUBLISHER']);
  });
});
