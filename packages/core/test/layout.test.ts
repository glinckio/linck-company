import { describe, expect, it } from 'vitest';
import { INITIAL_LAYOUT } from '../src/domain/world/initial-layout.ts';
import {
  boundsCenter,
  isInsideBounds,
  resolveSlot,
  toWorld,
  type WorldLayout,
} from '../src/domain/world/layout.ts';
import { validateLayout } from '../src/domain/world/validate-layout.ts';

const clone = (l: WorldLayout): WorldLayout => JSON.parse(JSON.stringify(l));

describe('initial layout', () => {
  it('passes all integrity checks', () => {
    expect(validateLayout(INITIAL_LAYOUT)).toEqual([]);
  });

  it('has the expected rooms and workstation count on each floor', () => {
    const kinds = (floor: string) =>
      INITIAL_LAYOUT.rooms
        .filter((r) => r.floorId === floor)
        .map((r) => r.kind)
        .sort();
    expect(kinds('floor.1')).toEqual(
      [
        'BOARD',
        'CAFE',
        'CORRIDOR',
        'DEVELOPMENT',
        'FINANCE',
        'INTERVIEW',
        'MEETING',
        'PRODUCT_DESIGN',
        'RECEPTION',
      ].sort(),
    );
    expect(kinds('floor.2')).toEqual(
      ['BOARD', 'CAFE', 'CORRIDOR', 'DEVELOPMENT', 'MEETING', 'PRODUCT_DESIGN'].sort(),
    );
    // ADR-0025: the content house has no project room, so no software work lands there.
    expect(kinds('floor.3')).toEqual(
      ['CAFE', 'CORRIDOR', 'NEWSROOM', 'REVIEW', 'SCREENING', 'STUDIO'].sort(),
    );
    const rooms = new Map(INITIAL_LAYOUT.rooms.map((r) => [r.id, r.floorId]));
    const desks = (floor: string) =>
      INITIAL_LAYOUT.workstations.filter((w) => rooms.get(w.roomId) === floor);
    expect(desks('floor.1')).toHaveLength(18);
    expect(desks('floor.2')).toHaveLength(13);
    expect(desks('floor.3')).toHaveLength(10);
    // The reception and the director's personal desk stay on floor 1 (layout v2 ids).
    expect(rooms.get('room.reception')).toBe('floor.1');
  });

  it('links the floors only through the elevator', () => {
    const floorOf = new Map(
      INITIAL_LAYOUT.waypoints.map((w) => [
        w.id,
        INITIAL_LAYOUT.rooms.find((r) => r.id === w.roomId)?.floorId,
      ]),
    );
    const crossings = INITIAL_LAYOUT.waypoints.flatMap((w) =>
      w.links.filter((l) => floorOf.get(l) !== floorOf.get(w.id)).map((l) => `${w.id}→${l}`),
    );
    expect(crossings.sort()).toEqual([
      'f2.wp.elevator→f3.wp.elevator',
      'f2.wp.elevator→wp.elevator',
      'f3.wp.elevator→f2.wp.elevator',
      'wp.elevator→f2.wp.elevator',
    ]);
  });

  it('gives every chair exactly one seat slot', () => {
    for (const chair of INITIAL_LAYOUT.objects.filter((o) => o.kind === 'CHAIR')) {
      expect(chair.slots.filter((s) => s.kind === 'SIT')).toHaveLength(1);
    }
  });

  it('keeps rooms inside the building footprint', () => {
    const half = { x: INITIAL_LAYOUT.size.width / 2, z: INITIAL_LAYOUT.size.depth / 2 };
    const building = { min: { x: -half.x, z: -half.z }, max: half };
    for (const r of INITIAL_LAYOUT.rooms) {
      expect(
        isInsideBounds(r.bounds.min, building) && isInsideBounds(r.bounds.max, building),
        r.id,
      ).toBe(true);
    }
  });
});

describe('validateLayout detects problems', () => {
  it('duplicate ids', () => {
    const l = clone(INITIAL_LAYOUT);
    l.objects.push({ ...(l.objects[0] as WorldLayout['objects'][number]), slots: [] });
    expect(validateLayout(l).map((i) => i.code)).toContain('DUPLICATE_ID');
  });

  it('objects outside their room and unknown rooms', () => {
    const l = clone(INITIAL_LAYOUT);
    const [a, b] = l.objects as [WorldLayout['objects'][number], WorldLayout['objects'][number]];
    a.position = { x: 100, z: 100 };
    b.roomId = 'room.nope';
    const codes = validateLayout(l).map((i) => i.code);
    expect(codes).toContain('OUT_OF_BOUNDS');
    expect(codes).toContain('UNKNOWN_ROOM');
  });

  it('broken, one-way and disconnected waypoints', () => {
    const l = clone(INITIAL_LAYOUT);
    l.waypoints.push({ id: 'wp.island', roomId: 'room.cafe', position: { x: 0, z: 5 }, links: [] });
    const cafe = l.waypoints.find((w) => w.id === 'wp.cafe');
    cafe?.links.push('wp.ghost', 'wp.meeting');
    const codes = validateLayout(l).map((i) => i.code);
    expect(codes).toEqual(
      expect.arrayContaining(['DISCONNECTED_WAYPOINT', 'UNKNOWN_WAYPOINT_LINK', 'ASYMMETRIC_LINK']),
    );
  });

  it('bad workstations and unknown entrance', () => {
    const l = clone(INITIAL_LAYOUT);
    (l.workstations[0] as WorldLayout['workstations'][number]).seatSlotId = 'nope';
    l.entranceWaypointId = 'wp.nowhere';
    const codes = validateLayout(l).map((i) => i.code);
    expect(codes).toContain('BAD_WORKSTATION');
    expect(codes).toContain('UNKNOWN_ENTRANCE');
  });
});

describe('geometry helpers', () => {
  it('computes bounds center', () => {
    expect(boundsCenter({ min: { x: -2, z: 0 }, max: { x: 4, z: 10 } })).toEqual({ x: 1, z: 5 });
  });
});

describe('slot resolution', () => {
  it('rotates offsets with the object yaw', () => {
    const p = toWorld({ x: 1, z: 1 }, Math.PI / 2, { x: 1, z: 0 });
    expect(p.x).toBeCloseTo(1);
    expect(p.z).toBeCloseTo(0);
  });

  it('resolves a workstation seat to its chair position', () => {
    const r = resolveSlot(INITIAL_LAYOUT, 'ws.eng.1.chair#seat');
    expect(r?.objectId).toBe('ws.eng.1.chair');
    expect(r?.position).toEqual({ x: -6, z: -8.2 });
    expect(r?.rotation).toBeCloseTo(Math.PI);
  });

  it('returns null for unknown slots', () => {
    expect(resolveSlot(INITIAL_LAYOUT, 'nope')).toBeNull();
  });
});
