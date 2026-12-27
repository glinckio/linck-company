import { describe, expect, it } from 'vitest';
import { FLOOR_LAYOUTS } from '../floors.ts';
import { computeAnchors } from './anchors.ts';

describe.each(['floor.1', 'floor.2', 'floor.3'] as const)('decoration anchors (%s)', (floorId) => {
  const layout = FLOOR_LAYOUTS[floorId];
  const a = computeAnchors(layout);
  const inside = (s: { x: number; z: number; roomId: string }) => {
    const r = layout.rooms.find((room) => room.id === s.roomId);
    return (
      !!r &&
      s.x >= r.bounds.min.x &&
      s.x <= r.bounds.max.x &&
      s.z >= r.bounds.min.z &&
      s.z <= r.bounds.max.z
    );
  };

  it('finds enough places in every category', () => {
    expect(a.floor.length).toBeGreaterThanOrEqual(10);
    expect(a.walls.length).toBeGreaterThanOrEqual(8);
    expect(a.desks.length).toBeGreaterThanOrEqual(10);
    expect(a.tables.length).toBeGreaterThanOrEqual(2);
    expect(a.corridor.length).toBeGreaterThanOrEqual(6);
    expect(a.wallRuns.length).toBeGreaterThan(0);
  });

  it('keeps every spot inside its room and clear of walkways and furniture', () => {
    for (const s of [...a.corners, ...a.floor, ...a.walls]) {
      expect(inside(s), `${s.roomId} ${s.x},${s.z}`).toBe(true);
      for (const w of layout.waypoints) {
        expect(Math.hypot(w.position.x - s.x, w.position.z - s.z)).toBeGreaterThanOrEqual(0.9);
      }
    }
  });

  it('spaces the floor spots apart', () => {
    for (const [i, p] of a.floor.entries()) {
      for (const q of a.floor.slice(i + 1)) {
        expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(2.4);
      }
    }
  });
});
