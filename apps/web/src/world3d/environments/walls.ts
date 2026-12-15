import type { WorldLayout } from '@empresa/core';

export interface WallSegment {
  /** Axis the wall runs along. 'x' = horizontal line at fixed z. */
  axis: 'x' | 'z';
  /** Fixed coordinate of the line (z for axis 'x', x for axis 'z'). */
  line: number;
  from: number;
  to: number;
  exterior: boolean;
}

export const DOOR_WIDTH = 1.3;
const EPS = 1e-6;

type Interval = [number, number];

/**
 * Derives wall segments from room bounds: every room edge becomes a wall, shared edges are
 * merged, and openings are cut wherever a DOOR object sits on the line.
 * Pure function — unit tested, no three.js.
 */
export function computeWalls(layout: WorldLayout): WallSegment[] {
  const halfW = layout.size.width / 2;
  const halfD = layout.size.depth / 2;
  const lines = new Map<string, { axis: 'x' | 'z'; line: number; intervals: Interval[] }>();

  const add = (axis: 'x' | 'z', line: number, a: number, b: number) => {
    const key = `${axis}:${line.toFixed(3)}`;
    let entry = lines.get(key);
    if (!entry) {
      entry = { axis, line, intervals: [] };
      lines.set(key, entry);
    }
    entry.intervals.push([Math.min(a, b), Math.max(a, b)]);
  };

  for (const room of layout.rooms) {
    const { min, max } = room.bounds;
    add('x', min.z, min.x, max.x);
    add('x', max.z, min.x, max.x);
    add('z', min.x, min.z, max.z);
    add('z', max.x, min.z, max.z);
  }

  // The corridor is open towards rooms only through doors, but its own long edges coincide
  // with room edges, so merging handles it. Doors cut openings on their line.
  const doors = layout.objects.filter((o) => o.kind === 'DOOR');

  const segments: WallSegment[] = [];
  for (const { axis, line, intervals } of lines.values()) {
    const merged = mergeIntervals(intervals);
    const openings: Interval[] = doors
      .filter((d) => Math.abs((axis === 'x' ? d.position.z : d.position.x) - line) < EPS)
      .map((d) => {
        const c = axis === 'x' ? d.position.x : d.position.z;
        return [c - DOOR_WIDTH / 2, c + DOOR_WIDTH / 2];
      });
    const exterior =
      axis === 'x'
        ? Math.abs(Math.abs(line) - halfD) < EPS
        : Math.abs(Math.abs(line) - halfW) < EPS;
    for (const [from, to] of subtractIntervals(merged, openings)) {
      if (to - from > 0.05) segments.push({ axis, line, from, to, exterior });
    }
  }
  return segments.sort(
    (a, b) => a.axis.localeCompare(b.axis) || a.line - b.line || a.from - b.from,
  );
}

export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  const out: Interval[] = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + EPS) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

export function subtractIntervals(base: Interval[], holes: Interval[]): Interval[] {
  let result = base.map((i): Interval => [i[0], i[1]]);
  for (const [ha, hb] of holes) {
    result = result.flatMap(([a, b]): Interval[] => {
      if (hb <= a || ha >= b) return [[a, b]];
      const parts: Interval[] = [];
      if (ha > a) parts.push([a, ha]);
      if (hb < b) parts.push([hb, b]);
      return parts;
    });
  }
  return result;
}
