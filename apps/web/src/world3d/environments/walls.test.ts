import { INITIAL_LAYOUT } from '@empresa/core';
import { describe, expect, it } from 'vitest';
import { FLOOR_LAYOUTS } from '../floors.ts';
import { computeWalls, DOOR_WIDTH, mergeIntervals, subtractIntervals } from './walls.ts';

describe('interval helpers', () => {
  it('merges overlapping and touching intervals', () => {
    expect(
      mergeIntervals([
        [5, 8],
        [0, 2],
        [2, 4],
        [3, 3.5],
      ]),
    ).toEqual([
      [0, 4],
      [5, 8],
    ]);
  });

  it('subtracts holes', () => {
    expect(
      subtractIntervals(
        [[0, 10]],
        [
          [2, 3],
          [9, 12],
        ],
      ),
    ).toEqual([
      [0, 2],
      [3, 9],
    ]);
    expect(subtractIntervals([[0, 1]], [[-1, 2]])).toEqual([]);
  });
});

describe.each(['floor.1', 'floor.2', 'floor.3'] as const)('computeWalls (%s)', (floorId) => {
  const layout = FLOOR_LAYOUTS[floorId];
  const walls = computeWalls(layout);

  it('produces no overlapping segments on the same line', () => {
    const byLine = new Map<string, typeof walls>();
    for (const w of walls)
      byLine.set(`${w.axis}${w.line}`, [...(byLine.get(`${w.axis}${w.line}`) ?? []), w]);
    for (const segs of byLine.values()) {
      for (let i = 1; i < segs.length; i++) {
        expect((segs[i]?.from ?? 0) >= (segs[i - 1]?.to ?? 0)).toBe(true);
      }
    }
  });

  it('leaves an opening at every door of the floor', () => {
    const doors = layout.objects.filter((o) => o.kind === 'DOOR');
    expect(doors.length).toBeGreaterThan(4);
    for (const door of doors) {
      const blocked = walls.some((w) => {
        const onLine = w.axis === 'x' ? door.position.z === w.line : door.position.x === w.line;
        const c = w.axis === 'x' ? door.position.x : door.position.z;
        return onLine && c > w.from && c < w.to;
      });
      expect(blocked, door.id).toBe(false);
    }
  });

  it('openings have the configured door width', () => {
    const north = walls.filter((w) => w.axis === 'x' && w.line === -1);
    // engineering door (x=-1 on floor 1, x=-6 on floor 2), newsroom door on floor 3
    const doorX = { 'floor.1': -1, 'floor.2': -6, 'floor.3': -11 }[floorId];
    const gapEnd = north.find((w) => Math.abs(w.from - (doorX + DOOR_WIDTH / 2)) < 1e-6);
    expect(gapEnd).toBeDefined();
  });

  it('closes the perimeter; only floor 1 has the street entrance', () => {
    const exterior = walls.filter((w) => w.exterior);
    const length = exterior.reduce((sum, w) => sum + (w.to - w.from), 0);
    const perimeter = 2 * (INITIAL_LAYOUT.size.width + INITIAL_LAYOUT.size.depth);
    expect(length).toBeCloseTo(floorId === 'floor.1' ? perimeter - DOOR_WIDTH : perimeter, 6);
  });
});
