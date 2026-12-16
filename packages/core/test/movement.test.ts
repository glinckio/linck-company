import { describe, expect, it } from 'vitest';
import { seedDemoCompany } from '../src/application/seed.ts';
import type { Employee, PathPoint } from '../src/domain/employees/employee.ts';
import { INITIAL_LAYOUT } from '../src/domain/world/initial-layout.ts';
import { isInsideBounds, type ObjectKind, type Vec2 } from '../src/domain/world/layout.ts';
import { validateLayout } from '../src/domain/world/validate-layout.ts';
import type { CoreEvent } from '../src/events/core-events.ts';
import { movementBehavior } from '../src/simulation/behaviors/movement-behavior.ts';
import { REALTIME_SPEED } from '../src/simulation/clock/sim-time.ts';
import { indexLayout } from '../src/simulation/engine/layout-index.ts';
import {
  type EngineOptions,
  SimulationEngine,
} from '../src/simulation/engine/simulation-engine.ts';
import { planPath, STAND_UP_STEPS } from '../src/simulation/movement/movement.ts';
import {
  findWaypointRoute,
  pathLength,
  SIT_FORWARD_OFFSET,
  WALK_SPEED_M_PER_MIN,
  walkBudgetPerStep,
} from '../src/simulation/movement/navigation.ts';

const index = indexLayout(INITIAL_LAYOUT);

function engineWith(extra: Partial<EngineOptions> = {}) {
  const engine = new SimulationEngine({
    layout: INITIAL_LAYOUT,
    seed: 'movement',
    wallClock: () => 0,
    behaviors: [movementBehavior()],
    ...extra,
  });
  seedDemoCompany(engine);
  return engine;
}

const emp = (engine: SimulationEngine, id: string) =>
  engine.getState().employees[id] as Readonly<Employee>;

/** Steps until nobody is walking (bounded). */
function settle(engine: SimulationEngine, max = 300): number {
  let n = 0;
  while (Object.values(engine.getState().employees).some((e) => e.movement) && n < max) {
    engine.step(1);
    n++;
  }
  return n;
}

function assertOccupancyInvariants(engine: SimulationEngine) {
  const s = engine.getState();
  const holders = Object.values(s.occupancy);
  // One slot per person (held or reserved), one person per slot.
  expect(new Set(holders).size).toBe(holders.length);
  for (const e of Object.values(s.employees)) {
    if (e.location.slotId) expect(s.occupancy[e.location.slotId]).toBe(e.id);
    if (e.movement?.targetSlotId) expect(s.occupancy[e.movement.targetSlotId]).toBe(e.id);
  }
}

// --- Furniture footprints (meters, object-local, before rotation) used to prove that
// --- every walkable segment stays clear. Approximates the procedural models.
const FOOTPRINT: Partial<Record<ObjectKind, { w: number; d: number }>> = {
  DESK: { w: 1.5, d: 0.78 },
  RECEPTION_COUNTER: { w: 2.4, d: 0.8 },
  MEETING_TABLE: { w: 4, d: 1.6 },
  SMALL_TABLE: { w: 1, d: 1 },
  SOFA: { w: 2, d: 0.9 },
  CHAIR: { w: 0.48, d: 0.46 },
  BOOKSHELF: { w: 1.6, d: 0.4 },
};

/** Does segment a→b intersect the rotated rectangle? (Liang–Barsky in object space.) */
function segmentHitsBox(a: Vec2, b: Vec2, center: Vec2, rot: number, w: number, d: number) {
  const toLocal = (p: Vec2) => {
    const dx = p.x - center.x;
    const dz = p.z - center.z;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    // inverse of layout.toWorld: x = dx·cos − dz·sin, z = dx·sin + dz·cos
    return { x: dx * c - dz * s, z: dx * s + dz * c };
  };
  const p = toLocal(a);
  const q = toLocal(b);
  let t0 = 0;
  let t1 = 1;
  const dx = q.x - p.x;
  const dz = q.z - p.z;
  const clip = (den: number, num: number) => {
    if (Math.abs(den) < 1e-12) return num <= 0;
    const t = num / den;
    if (den < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };
  return (
    clip(-dx, p.x + w / 2) &&
    clip(dx, w / 2 - p.x) &&
    clip(-dz, p.z + d / 2) &&
    clip(dz, d / 2 - p.z) &&
    t0 <= t1
  );
}

/** Furniture hit by a path, floor by floor (the elevator switches floors). */
function collisions(
  path: readonly PathPoint[],
  ignore: ReadonlySet<string>,
  startFloor: string,
): string[] {
  const hits: string[] = [];
  const floorOfWaypoint = (id: string) =>
    index.rooms.get(index.waypoints.get(id)?.roomId ?? '')?.floorId;
  let floor = startFloor;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1] as PathPoint;
    const b = path[i] as PathPoint;
    if (a.waypointId) floor = floorOfWaypoint(a.waypointId) ?? floor;
    for (const o of INITIAL_LAYOUT.objects) {
      const fp = FOOTPRINT[o.kind];
      if (!fp || ignore.has(o.id)) continue;
      if (index.rooms.get(o.roomId)?.floorId !== floor) continue;
      if (segmentHitsBox(a, b, o.position, o.rotation, fp.w, fp.d)) hits.push(`${o.id}@${i}`);
    }
  }
  return hits;
}

describe('navigation data', () => {
  it('layout stays valid with the extra waypoints', () => {
    expect(validateLayout(INITIAL_LAYOUT)).toEqual([]);
  });

  it('every slot has a placement whose points are inside its room', () => {
    const slots = INITIAL_LAYOUT.objects.flatMap((o) => o.slots);
    expect(index.slots.size).toBe(slots.length);
    for (const p of index.slots.values()) {
      const room = index.rooms.get(p.roomId);
      if (!room) throw new Error(p.roomId);
      for (const point of [...p.approach, p.stand]) {
        expect(isInsideBounds(point, room.bounds), p.slotId).toBe(true);
      }
      expect(index.waypoints.get(p.accessWaypointId)?.roomId).toBe(p.roomId);
    }
  });

  it('seated feet stand SIT_FORWARD_OFFSET in front of the seat, facing the seat direction', () => {
    const p = index.slots.get('ws.eng.1.chair#seat');
    // ws.eng.1: desk at (-6,-9) facing north → chair at z=-8.2 facing −Z.
    expect(p?.stand.x).toBeCloseTo(-6);
    expect(p?.stand.z).toBeCloseTo(-8.2 - SIT_FORWARD_OFFSET);
    expect(Math.abs(p?.heading ?? 0)).toBeCloseTo(Math.PI);
  });

  it('finds deterministic shortest routes', () => {
    const route = findWaypointRoute(index.waypoints, 'wp.engineering', 'wp.cafe');
    expect(route).toEqual([
      'wp.engineering',
      'wp.door.engineering',
      'wp.hall.c',
      'wp.hall.ce',
      'wp.door.cafe',
      'wp.cafe',
    ]);
    expect(findWaypointRoute(index.waypoints, 'wp.cafe', 'wp.cafe')).toEqual(['wp.cafe']);
    expect(findWaypointRoute(index.waypoints, 'wp.cafe', 'nope')).toBeNull();
  });

  it('paths between any desk and any shared seat never cross furniture', () => {
    const engine = engineWith();
    const failures: string[] = [];
    for (const e of Object.values(engine.getState().employees)) {
      for (const target of index.slots.values()) {
        if (index.workstationBySeat.has(target.slotId)) continue; // other people's desks
        const path = planPath(index, e as Employee, target);
        if (!path) {
          failures.push(`${e.id}→${target.slotId}: no path`);
          continue;
        }
        const ownChair = index.workstations.get(e.workstationId ?? '')?.chairId ?? '';
        const startFloor = index.rooms.get(e.location.roomId ?? 'room.reception')?.floorId;
        const hits = collisions(path, new Set([ownChair, target.objectId]), startFloor ?? '');
        if (hits.length) failures.push(`${e.id}→${target.slotId}: ${hits.join(', ')}`);
      }
    }
    expect(failures).toEqual([]);
  });
});

describe('MoveEmployee', () => {
  it('walks at a real pace in real time (ADR-0010): arrives in one step after standing up', () => {
    const engine = engineWith();
    engine.dispatch({ type: 'SetSimulationSpeed', speed: REALTIME_SPEED });
    engine.dispatch({
      type: 'MoveEmployee',
      employeeId: 'emp_5',
      destination: { kind: 'ROOM', roomId: 'room.meeting' },
    });
    const length = pathLength(emp(engine, 'emp_5').movement?.path ?? []);
    expect(length).toBeGreaterThan(WALK_SPEED_M_PER_MIN * 3);
    expect(walkBudgetPerStep(REALTIME_SPEED)).toBeCloseTo(90);
    expect(walkBudgetPerStep(1)).toBe(WALK_SPEED_M_PER_MIN);
    expect(walkBudgetPerStep(10)).toBe(WALK_SPEED_M_PER_MIN);
    expect(settle(engine)).toBe(STAND_UP_STEPS + Math.ceil(length / 90));
    expect(emp(engine, 'emp_5').status).toBe('IN_MEETING');
  });

  it('walks from the desk to a meeting seat and sits there', () => {
    const engine = engineWith();
    const events: CoreEvent[] = [];
    engine.subscribeAll((e) => events.push(e));
    const before = emp(engine, 'emp_5');
    const r = engine.dispatch({
      type: 'MoveEmployee',
      employeeId: 'emp_5',
      destination: { kind: 'ROOM', roomId: 'room.meeting' },
    });
    expect(r.ok).toBe(true);
    const walking = emp(engine, 'emp_5');
    expect(walking.status).toBe('WALKING');
    expect(walking.location.slotId).toBeNull();
    const target = walking.movement?.targetSlotId as string;
    expect(target).toBe('chair.meeting.1#seat');
    expect(engine.getState().occupancy[target]).toBe('emp_5');
    expect(engine.getState().occupancy[before.location.slotId as string]).toBeUndefined();

    const length = pathLength(walking.movement?.path ?? []);
    const steps = settle(engine);
    expect(steps).toBe(STAND_UP_STEPS + Math.ceil(length / WALK_SPEED_M_PER_MIN));

    const arrived = emp(engine, 'emp_5');
    const seat = index.slots.get(target);
    expect(arrived.status).toBe('IN_MEETING');
    expect(arrived.location).toEqual({
      roomId: 'room.meeting',
      waypointId: seat?.accessWaypointId,
      slotId: target,
    });
    expect(arrived.position).toEqual(seat?.stand);
    expect(arrived.heading).toBeCloseTo(seat?.heading ?? NaN);
    expect(events.map((e) => e.type)).toEqual([
      'EmployeeStatusChanged',
      'EmployeeMovementStarted',
      'EmployeeArrived',
      'EmployeeStatusChanged',
    ]);
  });

  it('moves at most WALK_SPEED meters per step along the path', () => {
    const engine = engineWith();
    engine.dispatch({
      type: 'MoveEmployee',
      employeeId: 'emp_1',
      destination: { kind: 'ROOM', roomId: 'room.cafe' },
    });
    let prev = emp(engine, 'emp_1').position;
    for (let i = 0; i < 40; i++) {
      engine.step(1);
      const now = emp(engine, 'emp_1').position;
      expect(Math.hypot(now.x - prev.x, now.z - prev.z)).toBeLessThanOrEqual(
        WALK_SPEED_M_PER_MIN + 1e-9,
      );
      prev = now;
    }
  });

  it('goes back to the own workstation and starts working', () => {
    const engine = engineWith();
    engine.dispatch({
      type: 'MoveEmployee',
      employeeId: 'emp_2',
      destination: { kind: 'ROOM', roomId: 'room.cafe' },
    });
    settle(engine);
    expect(emp(engine, 'emp_2').status).toBe('ON_BREAK');
    const r = engine.dispatch({
      type: 'MoveEmployee',
      employeeId: 'emp_2',
      destination: { kind: 'WORKSTATION' },
    });
    expect(r.ok).toBe(true);
    settle(engine);
    const e = emp(engine, 'emp_2');
    expect(e.status).toBe('WORKING');
    expect(e.location.slotId).toBe(`${e.workstationId}.chair#seat`);
  });

  it('never assigns the same seat twice and reports a full room', () => {
    const engine = engineWith();
    const ids = Object.keys(engine.getState().employees).slice(0, 9);
    const results = ids.map((id) =>
      engine.dispatch({
        type: 'MoveEmployee',
        employeeId: id,
        destination: { kind: 'ROOM', roomId: 'room.meeting' },
      }),
    );
    expect(results.slice(0, 8).every((r) => r.ok)).toBe(true);
    expect(results[8]).toEqual({
      ok: false,
      error: { code: 'NO_FREE_SLOT', roomId: 'room.meeting' },
    });
    assertOccupancyInvariants(engine);
    const targets = ids.slice(0, 8).map((id) => emp(engine, id).movement?.targetSlotId);
    expect(new Set(targets).size).toBe(8);
    settle(engine);
    assertOccupancyInvariants(engine);
  });

  it('rejects taken seats, other people’s desks and unknown targets', () => {
    const engine = engineWith();
    engine.dispatch({
      type: 'MoveEmployee',
      employeeId: 'emp_1',
      destination: { kind: 'SLOT', slotId: 'chair.cafe.1#seat' },
    });
    const taken = engine.dispatch({
      type: 'MoveEmployee',
      employeeId: 'emp_2',
      destination: { kind: 'SLOT', slotId: 'chair.cafe.1#seat' },
    });
    expect(taken).toEqual({
      ok: false,
      error: { code: 'SLOT_UNAVAILABLE', slotId: 'chair.cafe.1#seat' },
    });
    // emp_1 left their desk, but it is still theirs.
    const own = emp(engine, 'emp_1').workstationId;
    const desk = engine.dispatch({
      type: 'MoveEmployee',
      employeeId: 'emp_3',
      destination: { kind: 'SLOT', slotId: `${own}.chair#seat` },
    });
    expect(desk.ok).toBe(false);
    expect(
      engine.dispatch({
        type: 'MoveEmployee',
        employeeId: 'emp_3',
        destination: { kind: 'SLOT', slotId: 'nope' },
      }),
    ).toEqual({ ok: false, error: { code: 'UNKNOWN_SLOT', slotId: 'nope' } });
    expect(
      engine.dispatch({
        type: 'MoveEmployee',
        employeeId: 'emp_3',
        destination: { kind: 'WORKSTATION' },
      }),
    ).toEqual({ ok: false, error: { code: 'NO_CHANGE' } });
  });

  it('can be redirected mid-walk; the first reservation is released', () => {
    const engine = engineWith();
    engine.dispatch({
      type: 'MoveEmployee',
      employeeId: 'emp_4',
      destination: { kind: 'ROOM', roomId: 'room.cafe' },
    });
    const firstTarget = emp(engine, 'emp_4').movement?.targetSlotId as string;
    engine.step(6);
    const r = engine.dispatch({
      type: 'MoveEmployee',
      employeeId: 'emp_4',
      destination: { kind: 'ROOM', roomId: 'room.meeting' },
    });
    expect(r.ok).toBe(true);
    expect(engine.getState().occupancy[firstTarget]).toBeUndefined();
    // The new path starts where the employee is now.
    const m = emp(engine, 'emp_4').movement;
    expect(m?.path[0]).toMatchObject(emp(engine, 'emp_4').position);
    settle(engine);
    expect(emp(engine, 'emp_4').location.roomId).toBe('room.meeting');
    expect(emp(engine, 'emp_4').status).toBe('IN_MEETING');
    assertOccupancyInvariants(engine);
  });
});

describe('movement with the default behaviors', () => {
  it('keeps occupancy invariants for a whole simulated day and is deterministic', () => {
    const a = new SimulationEngine({ layout: INITIAL_LAYOUT, seed: 'day', wallClock: () => 0 });
    const b = new SimulationEngine({ layout: INITIAL_LAYOUT, seed: 'day', wallClock: () => 0 });
    seedDemoCompany(a);
    seedDemoCompany(b);
    let walks = 0;
    a.subscribe('EmployeeMovementStarted', () => walks++);
    for (let i = 0; i < 24 * 60; i++) {
      a.step(1);
      if (i % 10 === 0) assertOccupancyInvariants(a);
    }
    b.step(24 * 60);
    expect(walks).toBeGreaterThan(10);
    expect(JSON.stringify(a.snapshot())).toBe(JSON.stringify(b.snapshot()));
  });

  it('a snapshot taken mid-walk resumes identically', () => {
    const engine = engineWith();
    engine.dispatch({
      type: 'MoveEmployee',
      employeeId: 'emp_6',
      destination: { kind: 'ROOM', roomId: 'room.product' },
    });
    engine.step(5);
    const snap = engine.snapshot();
    const restored = SimulationEngine.fromSnapshot(snap, {
      layout: INITIAL_LAYOUT,
      wallClock: () => 0,
      behaviors: [movementBehavior()],
    });
    if (!restored.ok) throw new Error('restore failed');
    settle(engine);
    settle(restored.value);
    expect(restored.value.getState().employees).toEqual(engine.getState().employees);
  });
});
