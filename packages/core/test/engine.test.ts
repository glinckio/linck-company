import { describe, expect, it, vi } from 'vitest';
import { seedDemoCompany } from '../src/application/seed.ts';
import { INITIAL_LAYOUT } from '../src/domain/world/initial-layout.ts';
import type { CoreEvent } from '../src/events/core-events.ts';
import { REALTIME_SPEED } from '../src/simulation/clock/sim-time.ts';
import type { Behavior } from '../src/simulation/engine/engine-context.ts';
import {
  type EngineOptions,
  SimulationEngine,
} from '../src/simulation/engine/simulation-engine.ts';

const FIXED_WALL = () => Date.UTC(2026, 11, 15, 12, 0, 0);
const opts = (extra: Partial<EngineOptions> = {}): EngineOptions => ({
  layout: INITIAL_LAYOUT,
  seed: 'test-seed',
  wallClock: FIXED_WALL,
  ...extra,
});

function seeded(extra: Partial<EngineOptions> = {}) {
  const engine = new SimulationEngine(opts(extra));
  seedDemoCompany(engine);
  return engine;
}

function companyWithDept(extra: Partial<EngineOptions> = {}) {
  const engine = new SimulationEngine(opts({ behaviors: [], ...extra }));
  engine.dispatch({ type: 'CreateCompany', name: 'ACME' });
  const r = engine.dispatch({
    type: 'CreateDepartment',
    name: 'Eng',
    kind: 'ENGINEERING',
    color: '#123456',
    roomId: 'room.engineering',
  });
  if (!r.ok) throw new Error('setup');
  return { engine, deptId: (r.value[0] as CoreEvent).entityId };
}

const newEmployee = (deptId: string, workstationId: string | null = 'ws.eng.1') =>
  ({
    type: 'CreateEmployee',
    name: 'Ana',
    role: 'BACKEND_DEVELOPER',
    seniority: 'MID',
    departmentId: deptId,
    managerId: null,
    workstationId,
  }) as const;

describe('SimulationEngine — commands', () => {
  it('creates the seed company, departments and employees', () => {
    const engine = seeded();
    const s = engine.getState();
    expect(s.company?.name).toBe('Forja Digital');
    expect(Object.keys(s.departments)).toHaveLength(6);
    expect(Object.keys(s.employees)).toHaveLength(14);
    expect(Object.values(s.employees).every((e) => e.status === 'AVAILABLE')).toBe(true);
  });

  it('seats employees at their workstation without double occupancy', () => {
    const s = seeded().getState();
    const seats = Object.keys(s.occupancy);
    expect(seats).toHaveLength(14);
    expect(new Set(Object.values(s.occupancy)).size).toBe(14);
    for (const e of Object.values(s.employees))
      expect(s.occupancy[e.location.slotId ?? '']).toBe(e.id);
  });

  it('emits typed events with envelope metadata', () => {
    const engine = new SimulationEngine(opts({ behaviors: [] }));
    const r = engine.dispatch(
      { type: 'CreateCompany', name: '  ACME  ' },
      { correlationId: 'c-1' },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toEqual([
      {
        id: 'evt_1',
        type: 'CompanyCreated',
        sequence: 1,
        occurredAt: '2027-01-04T08:00:00.000Z',
        simMinute: 0,
        recordedAt: '2026-12-15T12:00:00.000Z',
        entityId: 'company_1',
        correlationId: 'c-1',
        schemaVersion: 1,
        payload: { name: 'ACME' },
      },
    ]);
  });

  it('publishes to subscribers and keeps a recent-events log', () => {
    const engine = new SimulationEngine(opts({ behaviors: [] }));
    const typed = vi.fn();
    const all = vi.fn();
    engine.subscribe('CompanyCreated', typed);
    engine.subscribeAll(all);
    engine.dispatch({ type: 'CreateCompany', name: 'ACME' });
    expect(typed).toHaveBeenCalledOnce();
    expect(all).toHaveBeenCalledOnce();
    expect(engine.recentEvents().map((e) => e.type)).toEqual(['CompanyCreated']);
  });

  it.each([
    [{ type: 'CreateCompany', name: '   ' }, 'INVALID_NAME'],
    [
      { type: 'CreateDepartment', name: 'X', kind: 'DESIGN', color: '#000000', roomId: null },
      'COMPANY_REQUIRED',
    ],
  ] as const)('rejects %o with %s', (command, code) => {
    const engine = new SimulationEngine(opts({ behaviors: [] }));
    const r = engine.dispatch(command);
    expect(r.ok ? null : r.error.code).toBe(code);
  });

  it('rejects a second company, bad colors and unknown rooms', () => {
    const { engine } = companyWithDept();
    const codes = [
      engine.dispatch({ type: 'CreateCompany', name: 'B' }),
      engine.dispatch({
        type: 'CreateDepartment',
        name: 'D',
        kind: 'DESIGN',
        color: 'red',
        roomId: null,
      }),
      engine.dispatch({
        type: 'CreateDepartment',
        name: 'D',
        kind: 'DESIGN',
        color: '#ffffff',
        roomId: 'room.x',
      }),
    ].map((r) => (r.ok ? null : r.error.code));
    expect(codes).toEqual(['COMPANY_ALREADY_EXISTS', 'INVALID_COLOR', 'UNKNOWN_ROOM']);
  });

  it('validates employee references and workstation ownership', () => {
    const { engine, deptId } = companyWithDept();
    expect(engine.dispatch(newEmployee(deptId)).ok).toBe(true);
    const codes = [
      engine.dispatch(newEmployee(deptId)), // same workstation
      engine.dispatch(newEmployee(deptId, 'ws.nope')),
      engine.dispatch(newEmployee('dept_404', null)),
      engine.dispatch({ ...newEmployee(deptId, null), managerId: 'emp_404' }),
      engine.dispatch({ ...newEmployee(deptId, null), name: '' }),
    ].map((r) => (r.ok ? null : r.error.code));
    expect(codes).toEqual([
      'WORKSTATION_TAKEN',
      'UNKNOWN_WORKSTATION',
      'UNKNOWN_DEPARTMENT',
      'UNKNOWN_EMPLOYEE',
      'INVALID_NAME',
    ]);
  });

  it('allows employees without a workstation (they start at the entrance)', () => {
    const { engine, deptId } = companyWithDept();
    const r = engine.dispatch(newEmployee(deptId, null));
    expect(r.ok).toBe(true);
    const e = engine.getState().employees.emp_1;
    expect(e?.location).toEqual({
      roomId: 'room.reception',
      waypointId: 'wp.entrance',
      slotId: null,
    });
    expect(e?.position).toEqual({ x: -16, z: -5 });
    expect(e?.movement).toBeNull();
  });

  it('changes status through the state machine', () => {
    const { engine, deptId } = companyWithDept();
    engine.dispatch(newEmployee(deptId));
    const good = engine.dispatch({
      type: 'ChangeEmployeeStatus',
      employeeId: 'emp_1',
      to: 'WORKING',
      reason: 't',
    });
    expect(good.ok && good.value[0]?.payload).toEqual({
      from: 'AVAILABLE',
      to: 'WORKING',
      reason: 't',
    });
    const bad = engine.dispatch({
      type: 'ChangeEmployeeStatus',
      employeeId: 'emp_1',
      to: 'IN_MEETING',
      reason: 't',
    });
    expect(bad.ok ? null : bad.error).toEqual({
      code: 'INVALID_STATUS_TRANSITION',
      from: 'WORKING',
      to: 'IN_MEETING',
    });
    const unknown = engine.dispatch({
      type: 'ChangeEmployeeStatus',
      employeeId: 'x',
      to: 'WORKING',
      reason: 't',
    });
    expect(unknown.ok ? null : unknown.error.code).toBe('UNKNOWN_EMPLOYEE');
  });

  it('does not change state or emit events when a command fails', () => {
    const { engine, deptId } = companyWithDept();
    engine.dispatch(newEmployee(deptId));
    const before = JSON.stringify(engine.getState().employees);
    const listener = vi.fn();
    engine.subscribeAll(listener);
    engine.dispatch(newEmployee(deptId)); // WORKSTATION_TAKEN
    expect(JSON.stringify(engine.getState().employees)).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('SimulationEngine — time', () => {
  it('advances by fixed steps from real time and honours pause/speed', () => {
    const engine = new SimulationEngine(opts({ behaviors: [], clock: { msPerStepAt1x: 100 } }));
    expect(engine.advance(250)).toBe(2);
    expect(engine.getState().clock.minute).toBe(2);

    engine.dispatch({ type: 'PauseSimulation' });
    expect(engine.advance(10_000)).toBe(0);
    expect(engine.dispatch({ type: 'PauseSimulation' }).ok).toBe(false); // NO_CHANGE

    engine.dispatch({ type: 'ResumeSimulation' });
    engine.dispatch({ type: 'SetSimulationSpeed', speed: 4 });
    expect(engine.advance(100)).toBe(4);
    expect(engine.getState().clock).toEqual({ minute: 6, speed: 4, paused: false });
  });

  it('real-time speed runs one virtual minute per real minute (at 1 s/step)', () => {
    const engine = new SimulationEngine(opts({ behaviors: [], clock: { msPerStepAt1x: 1000 } }));
    engine.dispatch({ type: 'SetSimulationSpeed', speed: REALTIME_SPEED });
    expect(engine.advance(59_000)).toBe(0);
    expect(engine.advance(1_500)).toBe(1);
    expect(engine.getState().clock.minute).toBe(1);
  });

  it('rejects invalid or unchanged speeds', () => {
    const engine = new SimulationEngine(opts({ behaviors: [] }));
    const bad = engine.dispatch({ type: 'SetSimulationSpeed', speed: 3 as never });
    const same = engine.dispatch({ type: 'SetSimulationSpeed', speed: 1 });
    expect([bad, same].map((r) => (r.ok ? null : r.error.code))).toEqual([
      'INVALID_SPEED',
      'NO_CHANGE',
    ]);
  });

  it('step() runs even while paused (manual advance)', () => {
    const engine = new SimulationEngine(opts({ behaviors: [] }));
    engine.dispatch({ type: 'PauseSimulation' });
    engine.step(5);
    expect(engine.getState().clock.minute).toBe(5);
  });

  it('emits a sampled hourly clock event', () => {
    const engine = new SimulationEngine(opts({ behaviors: [] }));
    const hours: number[] = [];
    engine.subscribe('SimulationHourChanged', (e) => hours.push(e.payload.hour));
    engine.step(180);
    expect(hours).toEqual([9, 10, 11]);
  });

  it('runs behaviors every step with a consistent context and increments revision', () => {
    const seen: number[] = [];
    const probe: Behavior = { name: 'probe', tick: (ctx) => seen.push(ctx.state.clock.minute) };
    const engine = new SimulationEngine(opts({ behaviors: [probe] }));
    const r0 = engine.revision;
    engine.step(3);
    expect(seen).toEqual([1, 2, 3]);
    expect(engine.revision).toBe(r0 + 3);
  });

  it('default behaviors only produce valid transitions', () => {
    const engine = seeded();
    const changes: CoreEvent[] = [];
    engine.subscribe('EmployeeStatusChanged', (e) => changes.push(e));
    engine.step(600);
    expect(changes.length).toBeGreaterThan(50);
    expect(engine.recentEvents().length).toBeLessThanOrEqual(200);
  });
});

describe('SimulationEngine — determinism & snapshots', () => {
  const run = (seed: string) => {
    const engine = seeded({ seed });
    const types: string[] = [];
    engine.subscribeAll((e) => types.push(`${e.simMinute}:${e.type}:${e.entityId}`));
    engine.step(480);
    return { state: JSON.stringify(engine.getState()), types };
  };

  it('same seed + same commands → identical state and events', () => {
    expect(run('alpha')).toEqual(run('alpha'));
  });

  it('different seeds diverge', () => {
    expect(run('alpha').state).not.toBe(run('beta').state);
  });

  it('accepts a numeric seed', () => {
    const engine = new SimulationEngine(opts({ seed: 42 }));
    expect(engine.getState().rngState).toBe(42);
  });

  it('a restored snapshot continues exactly like the original', () => {
    const original = seeded();
    original.step(120);
    const snap = original.snapshot();

    const restored = SimulationEngine.fromSnapshot(snap, {
      layout: INITIAL_LAYOUT,
      wallClock: FIXED_WALL,
    });
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(JSON.stringify(restored.value.getState())).toBe(JSON.stringify(original.getState()));

    original.step(240);
    restored.value.step(240);
    expect(JSON.stringify(restored.value.getState())).toBe(JSON.stringify(original.getState()));
  });

  it('snapshots are detached copies', () => {
    const engine = seeded();
    const snap = engine.snapshot();
    engine.step(60);
    expect(snap.state.clock.minute).toBe(0);
  });

  it('rejects incompatible snapshots', () => {
    const snap = seeded().snapshot();
    const o = { layout: INITIAL_LAYOUT };
    const codes = [
      SimulationEngine.fromSnapshot({ ...snap, kind: 'x' } as never, o),
      SimulationEngine.fromSnapshot({ ...snap, state: { ...snap.state, schemaVersion: 99 } }, o),
      SimulationEngine.fromSnapshot(snap, { layout: { ...INITIAL_LAYOUT, id: 'other' } }),
    ].map((r) => (r.ok ? null : r.error.code));
    expect(codes).toEqual(['BAD_SNAPSHOT', 'SCHEMA_MISMATCH', 'LAYOUT_MISMATCH']);
  });
});
