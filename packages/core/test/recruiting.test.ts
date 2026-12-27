import { describe, expect, it } from 'vitest';
import { ensureRecruiter, seedCompany } from '../src/application/seed.ts';
import { INITIAL_LAYOUT } from '../src/domain/world/initial-layout.ts';
import type { CoreEvent, CoreEventType } from '../src/events/core-events.ts';
import { absoluteMinute } from '../src/simulation/clock/sim-time.ts';
import { migrateState } from '../src/simulation/engine/migrations.ts';
import { SimulationEngine } from '../src/simulation/engine/simulation-engine.ts';

// Tuesday 2026-12-15, noon.
const FIXED_WALL = () => Date.UTC(2026, 11, 15, 12, 0, 0);

function realCompany(seed = 'hr') {
  const engine = new SimulationEngine({ layout: INITIAL_LAYOUT, seed, wallClock: FIXED_WALL });
  seedCompany(engine);
  return engine;
}

function collect(engine: SimulationEngine, type: CoreEventType): CoreEvent[] {
  const out: CoreEvent[] = [];
  engine.subscribe(type, (e) => out.push(e));
  return out;
}

function openPosition(engine: SimulationEngine) {
  const s = engine.getState();
  const luana = Object.values(s.employees).find((e) => e.role === 'RECRUITER');
  const eng = Object.values(s.departments).find((d) => d.kind === 'ENGINEERING');
  if (!luana || !eng) throw new Error('seed');
  const r = engine.dispatch({
    type: 'OpenJobPosition',
    title: 'Dev front-end',
    role: 'FRONTEND_DEVELOPER',
    departmentId: eng.id,
    seniority: 'MID',
    skills: ['TypeScript', 'React'],
    recruiterId: luana.id,
  });
  expect(r.ok).toBe(true);
  return { luana, positionId: Object.keys(engine.getState().positions)[0] ?? '' };
}

describe('HR runs hiring on her own', () => {
  it('interviews every candidate in the interview room, then hires the best one', () => {
    const engine = realCompany();
    // Wednesday 09:00: Luana is at her desk.
    engine.step(
      absoluteMinute(engine.getState().startDate, 1, 9 * 60) - engine.getState().clock.minute,
    );
    const interviews = collect(engine, 'InterviewCompleted');
    const hired = collect(engine, 'CandidateHired');
    const { luana, positionId } = openPosition(engine);

    for (let i = 0; i < 3 * 24 && engine.getState().positions[positionId]?.status === 'OPEN'; i++) {
      engine.step(60);
    }
    const s = engine.getState();
    const position = s.positions[positionId];
    expect(position?.status).toBe('FILLED');
    expect(interviews.length).toBeGreaterThanOrEqual(3);
    // Interviews were Luana's, in the interview room, never overlapping.
    const meetings = Object.values(s.meetings)
      .filter((m) => m.kind === 'INTERVIEW')
      .sort((a, b) => a.startMinute - b.startMinute);
    expect(meetings.every((m) => m.roomId === 'room.interview')).toBe(true);
    expect(meetings.every((m) => m.participantIds.includes(luana.id))).toBe(true);
    for (let k = 1; k < meetings.length; k++) {
      const prev = meetings[k - 1];
      const cur = meetings[k];
      if (prev && cur) {
        expect(cur.startMinute).toBeGreaterThanOrEqual(prev.startMinute + prev.durationMinutes);
      }
    }
    // The best interview won, and the new person has a desk in engineering on floor 1.
    expect(hired).toHaveLength(1);
    const winner = s.candidates[hired[0]?.entityId ?? ''];
    const scores = position?.candidateIds.map((id) => s.candidates[id]?.interviewScore ?? 0) ?? [];
    expect(winner?.interviewScore).toBe(Math.max(...scores));
    const newcomer = s.employees[position?.hiredEmployeeId ?? ''];
    expect(newcomer?.employment).toBe('STAFF');
    expect(newcomer?.workstationId).toMatch(/^ws\.eng\./);
  });

  it('does not interview outside working hours', () => {
    const engine = realCompany();
    // Tuesday 20:00: everyone went home.
    engine.step(
      absoluteMinute(engine.getState().startDate, 0, 20 * 60) - engine.getState().clock.minute,
    );
    openPosition(engine);
    engine.step(6 * 60);
    expect(
      Object.values(engine.getState().meetings).filter((m) => m.kind === 'INTERVIEW'),
    ).toHaveLength(0);
  });

  it('ensureRecruiter adds Luana to older saves once', () => {
    const engine = realCompany();
    const luana = Object.values(engine.getState().employees).find((e) => e.role === 'RECRUITER');
    expect(ensureRecruiter(engine)).toBe(false);
    engine.dispatch({ type: 'DismissEmployee', employeeId: luana?.id ?? '' });
    engine.step(24 * 60);
    expect(Object.values(engine.getState().employees).some((e) => e.role === 'RECRUITER')).toBe(
      false,
    );
    expect(ensureRecruiter(engine)).toBe(true);
    expect(ensureRecruiter(engine)).toBe(false);
  });

  it('migrates v5 positions to manual hiring', () => {
    const engine = realCompany();
    openPosition(engine);
    const s = JSON.parse(JSON.stringify(engine.getState()));
    s.schemaVersion = 5;
    for (const p of Object.values(s.positions) as { recruiterId?: unknown }[]) delete p.recruiterId;
    const migrated = migrateState(s);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.value.schemaVersion).toBe(10);
      expect(Object.values(migrated.value.positions).every((p) => p.recruiterId === null)).toBe(
        true,
      );
    }
  });
});
