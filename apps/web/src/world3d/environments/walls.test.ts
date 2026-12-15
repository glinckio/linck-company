import { INITIAL_LAYOUT } from '@empresa/core';
import { describe, expect, it } from 'vitest';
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

describe('computeWalls (initial layout)', () => {
  const walls = computeWalls(INITIAL_LAYOUT);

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

  it('leaves an opening at every door', () => {
    for (const door of INITIAL_LAYOUT.objects.filter((o) => o.kind === 'DOOR')) {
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
    // engineering door at x=-1 → gap from -1.65 to -0.35
    const gapEnd = north.find((w) => Math.abs(w.from - (-1 + DOOR_WIDTH / 2)) < 1e-6);
    expect(gapEnd).toBeDefined();
  });

  it('marks the building perimeter as exterior and fully covers it except the entrance', () => {
    const exterior = walls.filter((w) => w.exterior);
    const length = exterior.reduce((sum, w) => sum + (w.to - w.from), 0);
    const perimeter = 2 * (INITIAL_LAYOUT.size.width + INITIAL_LAYOUT.size.depth);
    expect(length).toBeCloseTo(perimeter - DOOR_WIDTH, 6);
  });
});
