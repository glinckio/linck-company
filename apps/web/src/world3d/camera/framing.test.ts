import { INITIAL_LAYOUT } from '@empresa/core';
import { describe, expect, it } from 'vitest';
import { framingForBounds, orthographicZoom, perspectiveDistance } from './framing.ts';

describe('camera framing', () => {
  it('centers on the room and scales radius with margin', () => {
    const room = INITIAL_LAYOUT.rooms.find((r) => r.id === 'room.meeting');
    const f = framingForBounds(room?.bounds ?? { min: { x: 0, z: 0 }, max: { x: 0, z: 0 } }, 1);
    expect(f.center).toEqual({ x: 11, z: -6 });
    expect(f.radius).toBeCloseTo(Math.hypot(10, 10) / 2);
  });

  it('needs more distance for narrower FOV and portrait aspect', () => {
    const wide = perspectiveDistance(10, 30, 16 / 9);
    expect(perspectiveDistance(10, 20, 16 / 9)).toBeGreaterThan(wide);
    expect(perspectiveDistance(10, 30, 0.5)).toBeGreaterThan(wide);
  });

  it('fits the circle exactly at the limiting FOV', () => {
    const d = perspectiveDistance(10, 30, 2);
    expect(10 / d).toBeCloseTo(Math.tan((15 * Math.PI) / 180));
  });

  it('orthographic zoom uses the smaller viewport side', () => {
    expect(orthographicZoom(10, 1600, 900)).toBe(45);
  });
});
