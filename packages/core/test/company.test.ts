import { describe, expect, it } from 'vitest';
import {
  directorDay,
  freeWorkstationIds,
  pendingApprovals,
} from '../src/application/queries/queries.ts';
import { seedCompany, seedDemoCompany } from '../src/application/seed.ts';
import { routineFor, routineIntentAt } from '../src/domain/employees/routine.ts';
import { INITIAL_LAYOUT } from '../src/domain/world/initial-layout.ts';
import type { CoreEvent, CoreEventType } from '../src/events/core-events.ts';
import { absoluteMinute } from '../src/simulation/clock/sim-time.ts';
import { migrateState } from '../src/simulation/engine/migrations.ts';
import { ACTIVITY_HISTORY_LIMIT } from '../src/simulation/engine/sim-state.ts';
import { SimulationEngine } from '../src/simulation/engine/simulation-engine.ts';

const FIXED_WALL = () => Date.UTC(2026, 11, 15, 12, 0, 0);

function seeded(seed = 'company') {
  const engine = new SimulationEngine({ layout: INITIAL_LAYOUT, seed, wallClock: FIXED_WALL });
  seedDemoCompany(engine);
  return engine;
}

const at = (engine: SimulationEngine, day: number, hh: number, mm = 0) =>
  absoluteMinute(engine.getState().startDate, day, hh * 60 + mm);

/** Steps until the clock reaches `minute`. */
function stepTo(engine: SimulationEngine, minute: number) {
  engine.step(Math.max(0, minute - engine.getState().clock.minute));
}

function collect(engine: SimulationEngine, type: CoreEventType): CoreEvent[] {
  const out: CoreEvent[] = [];
  engine.subscribe(type, (e) => out.push(e));
  return out;
}

const byName = (engine: SimulationEngine, name: string) => {
  const e = Object.values(engine.getState().employees).find((x) => x.name === name);
  if (!e) throw new Error(name);
  return e;
};

describe('routine', () => {
  it('is deterministic per employee and within working hours', () => {
    const r = routineFor('emp_1');
    expect(routineFor('emp_1')).toEqual(r);
    expect(r.arriveAt).toBeGreaterThanOrEqual(7 * 60 + 40);
    expect(r.arriveAt).toBeLessThanOrEqual(8 * 60);
    expect(r.leaveAt).toBeGreaterThanOrEqual(17 * 60);
    expect(routineIntentAt(r, 1, r.lunchAt)).toBe('LUNCH');
    expect(routineIntentAt(r, 1, r.breaks[0] as number)).toBe('BREAK');
    expect(routineIntentAt(r, 1, 6 * 60)).toBe('OUT');
    expect(routineIntentAt(r, 6, 12 * 60)).toBe('OUT'); // Saturday
    expect(routineIntentAt(r, 2, 9 * 60)).toBe('DESK');
  });

  it('everyone goes home in the evening and comes back the next morning', () => {
    const engine = seeded();
    stepTo(engine, at(engine, 0, 19));
    const night = Object.values(engine.getState().employees);
    expect(night.every((e) => e.status === 'OFFLINE' && e.location.roomId === null)).toBe(true);
    stepTo(engine, at(engine, 1, 8, 45));
    const morning = Object.values(engine.getState().employees);
    expect(morning.every((e) => e.location.roomId !== null)).toBe(true);
  });

  it('nobody comes in on the weekend', () => {
    const engine = seeded();
    stepTo(engine, at(engine, 5, 11)); // Saturday 11:00
    expect(Object.values(engine.getState().employees).every((e) => e.status === 'OFFLINE')).toBe(
      true,
    );
  });

  it('uses the cafe for breaks and lunch', () => {
    const engine = seeded();
    const visits = new Set<string>();
    engine.subscribe('EmployeeArrived', (e) => {
      if (e.payload.roomId === 'room.cafe') visits.add(e.entityId);
    });
    const breaks = collect(engine, 'EmployeeStatusChanged');
    stepTo(engine, at(engine, 0, 16));
    expect(visits.size).toBeGreaterThan(3);
    expect(
      breaks.some((e) => e.type === 'EmployeeStatusChanged' && e.payload.to === 'ON_BREAK'),
    ).toBe(true);
  });

  it('a director order lasts until the next routine change', () => {
    const engine = seeded();
    const diego = byName(engine, 'Diego Nakamura');
    engine.dispatch({
      type: 'MoveEmployee',
      employeeId: diego.id,
      destination: { kind: 'ROOM', roomId: 'room.cafe' },
    });
    engine.step(30);
    expect(engine.getState().employees[diego.id]?.location.roomId).toBe('room.cafe');
  });
});

describe('tasks', () => {
  it('seeded people start working on their tasks right away', () => {
    const engine = seeded();
    engine.step(2);
    const s = engine.getState();
    const inProgress = Object.values(s.tasks).filter((t) => t.status === 'IN_PROGRESS');
    expect(inProgress.length).toBeGreaterThanOrEqual(10);
    const working = Object.values(s.employees).filter(
      (e) => e.status === 'WORKING' || e.status === 'FOCUSED',
    );
    expect(working.length).toBeGreaterThanOrEqual(10);
  });

  it('goes TODO → IN_PROGRESS → IN_REVIEW → DONE with history', () => {
    const engine = seeded();
    const s = engine.getState();
    const project = Object.values(s.projects)[2]?.id as string; // internal
    const pedro = byName(engine, 'Pedro Vasconcelos');
    const r = engine.dispatch({
      type: 'CreateTask',
      projectId: project,
      title: 'Ícone do portfólio',
      priority: 'URGENT',
      assigneeId: pedro.id,
      effortMinutes: 10,
    });
    expect(r.ok).toBe(true);
    const id = (r.ok ? r.value[0]?.entityId : '') as string;
    engine.step(15);
    expect(engine.getState().tasks[id]?.status).toBe('IN_REVIEW');
    engine.step(40);
    const task = engine.getState().tasks[id];
    expect(task?.status).toBe('DONE');
    expect(task?.history.map((h) => h.to)).toEqual(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']);
  });

  it('freelance deliverables wait for the director; changes send them back', () => {
    const engine = seeded();
    const project = Object.values(engine.getState().projects)[0]?.id as string;
    const diego = byName(engine, 'Diego Nakamura');
    const r = engine.dispatch({
      type: 'CreateTask',
      projectId: project,
      title: 'Entrega para o cliente',
      priority: 'URGENT',
      assigneeId: diego.id,
      effortMinutes: 8,
      needsDirectorApproval: true,
    });
    const id = (r.ok ? r.value[0]?.entityId : '') as string;
    engine.step(120);
    expect(engine.getState().tasks[id]?.status).toBe('IN_REVIEW');
    expect(pendingApprovals(engine.getState()).tasks.map((t) => t.id)).toContain(id);
    expect(
      engine.dispatch({ type: 'RequestTaskChanges', taskId: id, note: 'ajustar cores' }).ok,
    ).toBe(true);
    expect(engine.getState().tasks[id]?.status).toBe('IN_PROGRESS');
    engine.step(30);
    expect(engine.getState().tasks[id]?.status).toBe('IN_REVIEW');
    expect(engine.dispatch({ type: 'ApproveTask', taskId: id }).ok).toBe(true);
    expect(engine.getState().tasks[id]?.status).toBe('DONE');
  });

  it('dependencies block a task until they are done', () => {
    const engine = new SimulationEngine({
      layout: INITIAL_LAYOUT,
      seed: 'deps',
      wallClock: FIXED_WALL,
    });
    seedDemoCompany(engine);
    const project = Object.values(engine.getState().projects)[0]?.id as string;
    const larissa = byName(engine, 'Larissa Couto');
    const a = engine.dispatch({
      type: 'CreateTask',
      projectId: project,
      title: 'A',
      priority: 'LOW',
      assigneeId: null,
      effortMinutes: 600,
    });
    const aId = (a.ok ? a.value[0]?.entityId : '') as string;
    const b = engine.dispatch({
      type: 'CreateTask',
      projectId: project,
      title: 'B',
      priority: 'URGENT',
      assigneeId: larissa.id,
      dependsOn: [aId],
    });
    const bId = (b.ok ? b.value[0]?.entityId : '') as string;
    engine.step(10);
    expect(engine.getState().tasks[bId]?.status).toBe('BLOCKED');
    expect(engine.dispatch({ type: 'ChangeTaskStatus', taskId: aId, to: 'CANCELLED' }).ok).toBe(
      true,
    );
    engine.step(5);
    expect(engine.getState().tasks[bId]?.status).not.toBe('BLOCKED');
  });

  it('rejects invalid commands without changing state', () => {
    const engine = seeded();
    // Correlation ids advance a counter even on failure; everything else must be untouched.
    const snapshot = () => JSON.stringify({ ...engine.getState(), sequences: null });
    const before = snapshot();
    expect(
      engine.dispatch({
        type: 'CreateTask',
        projectId: 'prj_x',
        title: 'x',
        priority: 'LOW',
        assigneeId: null,
      }),
    ).toMatchObject({ ok: false, error: { code: 'UNKNOWN_PROJECT' } });
    expect(engine.dispatch({ type: 'ApproveTask', taskId: 'task_1' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_TASK_TRANSITION' },
    });
    expect(
      engine.dispatch({ type: 'CreateProject', name: 'Freela', client: null, kind: 'FREELANCE' }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_FIELD' } });
    expect(snapshot()).toBe(before);
  });
});

describe('meetings', () => {
  it('deleting a recurring meeting stops future instances', () => {
    const engine = seeded();
    const recurring = Object.values(engine.getState().recurringMeetings);
    expect(recurring.length).toBeGreaterThan(0);
    for (const r of recurring) {
      expect(engine.dispatch({ type: 'DeleteRecurringMeeting', recurringMeetingId: r.id }).ok).toBe(
        true,
      );
    }
    expect(
      engine.dispatch({ type: 'DeleteRecurringMeeting', recurringMeetingId: 'rec_x' }),
    ).toMatchObject({ ok: false, error: { code: 'UNKNOWN_MEETING' } });
    const titles = new Set(recurring.map((r) => r.title));
    stepTo(engine, at(engine, 1, 12));
    const tomorrow = Object.values(engine.getState().meetings).filter(
      (m) => titles.has(m.title) && m.startMinute >= at(engine, 1, 0),
    );
    expect(tomorrow).toHaveLength(0);
  });

  it('validates room, time, capacity and conflicts', () => {
    const engine = seeded();
    const ids = Object.keys(engine.getState().employees);
    const base = {
      type: 'ScheduleMeeting' as const,
      title: 'Planning',
      kind: 'PLANNING' as const,
      roomId: 'room.meeting',
      startMinute: at(engine, 0, 14),
      durationMinutes: 60,
      participantIds: ids.slice(0, 3),
      withDirector: false,
    };
    expect(engine.dispatch({ ...base, roomId: 'room.cafe' })).toMatchObject({
      ok: false,
      error: { code: 'ROOM_NOT_BOOKABLE' },
    });
    expect(engine.dispatch({ ...base, startMinute: -10 })).toMatchObject({
      ok: false,
      error: { code: 'IN_THE_PAST' },
    });
    expect(engine.dispatch({ ...base, participantIds: ids.slice(0, 9) })).toMatchObject({
      ok: false,
      error: { code: 'ROOM_CAPACITY' },
    });
    expect(engine.dispatch(base).ok).toBe(true);
    expect(engine.dispatch({ ...base, participantIds: ids.slice(5, 7) })).toMatchObject({
      ok: false,
      error: { code: 'ROOM_CONFLICT' },
    });
    expect(
      engine.dispatch({ ...base, roomId: 'room.board', participantIds: ids.slice(2, 3) }),
    ).toMatchObject({ ok: false, error: { code: 'PARTICIPANT_CONFLICT' } });
  });

  it('gathers participants, runs and ends, then everyone returns', () => {
    const engine = seeded();
    const ids = ['Diego Nakamura', 'Larissa Couto', 'Camila Ferraz'].map(
      (n) => byName(engine, n).id,
    );
    const r = engine.dispatch({
      type: 'ScheduleMeeting',
      title: 'Revisão técnica',
      kind: 'TECHNICAL',
      roomId: 'room.meeting',
      startMinute: at(engine, 0, 14),
      durationMinutes: 30,
      participantIds: ids,
      withDirector: false,
    });
    const id = (r.ok ? r.value[0]?.entityId : '') as string;
    stepTo(engine, at(engine, 0, 14, 5));
    const m = engine.getState().meetings[id];
    expect(m?.status).toBe('IN_PROGRESS');
    expect(m?.attendeeIds).toEqual(ids);
    for (const pid of ids) expect(engine.getState().employees[pid]?.status).toBe('IN_MEETING');
    stepTo(engine, at(engine, 0, 14, 31));
    expect(engine.getState().meetings[id]?.status).toBe('DONE');
    for (const pid of ids) {
      const e = engine.getState().employees[pid];
      expect(e?.meetingId).toBeNull();
      expect(e?.status).not.toBe('IN_MEETING');
    }
  });

  it('cancelling a gathering meeting releases participants', () => {
    const engine = seeded();
    const ids = [byName(engine, 'Thiago Moreira').id];
    const r = engine.dispatch({
      type: 'ScheduleMeeting',
      title: 'Deploy',
      kind: 'TECHNICAL',
      roomId: 'room.board',
      startMinute: at(engine, 0, 14),
      durationMinutes: 15,
      participantIds: ids,
      withDirector: false,
    });
    const id = (r.ok ? r.value[0]?.entityId : '') as string;
    stepTo(engine, at(engine, 0, 13, 55));
    expect(engine.getState().meetings[id]?.status).toBe('GATHERING');
    expect(engine.dispatch({ type: 'CancelMeeting', meetingId: id }).ok).toBe(true);
    expect(engine.getState().employees[ids[0] as string]?.meetingId).toBeNull();
  });

  it('creates dailies every working day', () => {
    const engine = seeded();
    const started = collect(engine, 'MeetingStarted');
    stepTo(engine, at(engine, 1, 12));
    const dailies = started.filter(
      (e) => e.type === 'MeetingStarted' && e.payload.title.startsWith('Daily'),
    );
    expect(dailies).toHaveLength(4);
  });
});

describe("director's day and the assistant", () => {
  it('seeds an agenda, tasks and a client meeting the assistant calls people to', () => {
    const engine = seeded();
    const s = engine.getState();
    expect(directorDay(s, 0).length).toBe(3);
    expect(Object.values(s.directorTasks)).toHaveLength(3);
    const calls = collect(engine, 'MeetingCallStarted');
    const briefings = collect(engine, 'DailyBriefingPrepared');
    const reminders = collect(engine, 'DirectorReminder');
    stepTo(engine, at(engine, 0, 11, 5));
    expect(briefings).toHaveLength(1);
    expect(calls).toHaveLength(1);
    expect(reminders.length).toBeGreaterThanOrEqual(1);
    const client = Object.values(engine.getState().meetings).find((m) => m.kind === 'CLIENT');
    expect(client?.status).toBe('IN_PROGRESS');
    expect(client?.attendeeIds.length).toBe(3);
  });

  it('detects conflicts in the director agenda', () => {
    const engine = seeded();
    const r = engine.dispatch({
      type: 'AddAgendaItem',
      title: 'Dentista',
      kind: 'PERSONAL',
      startMinute: at(engine, 0, 14, 30),
      durationMinutes: 60,
    });
    expect(r).toMatchObject({ ok: false, error: { code: 'DIRECTOR_CONFLICT' } });
    expect(
      engine.dispatch({
        type: 'AddAgendaItem',
        title: 'Dentista',
        kind: 'PERSONAL',
        startMinute: at(engine, 0, 15, 30),
        durationMinutes: 60,
      }).ok,
    ).toBe(true);
  });

  it('completes and cancels director tasks', () => {
    const engine = seeded();
    const [a, b] = Object.keys(engine.getState().directorTasks);
    expect(engine.dispatch({ type: 'CompleteDirectorTask', directorTaskId: a as string }).ok).toBe(
      true,
    );
    expect(
      engine.dispatch({ type: 'CompleteDirectorTask', directorTaskId: a as string }),
    ).toMatchObject({ ok: false });
    expect(engine.dispatch({ type: 'CancelDirectorTask', directorTaskId: b as string }).ok).toBe(
      true,
    );
    expect(engine.getState().directorTasks[a as string]?.status).toBe('DONE');
  });

  it('cancelling an agenda item cancels its meeting', () => {
    const engine = seeded();
    const item = Object.values(engine.getState().agenda).find((a) => a.meetingId);
    expect(engine.dispatch({ type: 'CancelAgendaItem', agendaItemId: item?.id as string }).ok).toBe(
      true,
    );
    expect(engine.getState().meetings[item?.meetingId as string]?.status).toBe('CANCELLED');
  });
});

describe('hiring and team management (Phase 4)', () => {
  function withPosition() {
    const engine = seeded('hiring');
    const dept = Object.values(engine.getState().departments).find((d) => d.kind === 'ENGINEERING');
    const r = engine.dispatch({
      type: 'OpenJobPosition',
      title: 'Dev Mobile',
      role: 'MOBILE_DEVELOPER',
      departmentId: dept?.id as string,
      seniority: 'MID',
      skills: ['React Native'],
    });
    expect(r.ok).toBe(true);
    const position = Object.values(engine.getState().positions)[0];
    return {
      engine,
      position: position?.id as string,
      candidates: position?.candidateIds as string[],
    };
  }

  it('opens a position with three fictional candidates', () => {
    const { engine, candidates } = withPosition();
    expect(candidates).toHaveLength(3);
    for (const id of candidates) expect(engine.getState().candidates[id]?.status).toBe('APPLIED');
  });

  it('interview → hire → the new employee walks to the desk and gets work', () => {
    const { engine, candidates } = withPosition();
    const cid = candidates[0] as string;
    const interviewer = byName(engine, 'Helena Prado').id;
    expect(
      engine.dispatch({
        type: 'ScheduleInterview',
        candidateId: cid,
        interviewerId: interviewer,
        startMinute: at(engine, 0, 14),
      }).ok,
    ).toBe(true);
    const visitorId = engine.getState().candidates[cid]?.employeeId as string;
    expect(engine.getState().employees[visitorId]?.location.roomId).toBeNull(); // waiting outside
    stepTo(engine, at(engine, 0, 14, 5));
    expect(engine.getState().employees[visitorId]?.status).toBe('IN_INTERVIEW');
    expect(engine.getState().employees[interviewer]?.status).toBe('IN_INTERVIEW');
    stepTo(engine, at(engine, 0, 15));
    const c = engine.getState().candidates[cid];
    expect(c?.status).toBe('INTERVIEWED');
    expect(c?.interviewScore).toBeGreaterThan(0);
    expect(pendingApprovals(engine.getState()).candidates.map((x) => x.id)).toContain(cid);
    expect(
      engine.dispatch({
        type: 'HireCandidate',
        candidateId: cid,
        workstationId: 'ws.board',
        managerId: interviewer,
      }),
    ).toMatchObject({ ok: false, error: { code: 'WORKSTATION_RESERVED' } });
    expect(
      engine.dispatch({
        type: 'HireCandidate',
        candidateId: cid,
        workstationId: 'ws.eng.1',
        managerId: interviewer,
      }),
    ).toMatchObject({ ok: false, error: { code: 'WORKSTATION_TAKEN' } });
    const free = freeWorkstationIds(engine.getState(), INITIAL_LAYOUT);
    expect(free.filter((id) => !/^f[23]\./.test(id))).toEqual([
      'ws.prd.5',
      'ws.people',
      'ws.finance',
    ]);
    expect(free.filter((id) => id.startsWith('f2.'))).toHaveLength(12);
    expect(
      engine.dispatch({
        type: 'HireCandidate',
        candidateId: cid,
        workstationId: 'ws.prd.5',
        managerId: interviewer,
      }).ok,
    ).toBe(true);
    stepTo(engine, at(engine, 0, 16, 30));
    const hired = engine.getState().employees[visitorId];
    expect(hired?.employment).toBe('STAFF');
    expect(hired?.workstationId).toBe('ws.prd.5');
    expect(Object.values(engine.getState().tasks).some((t) => t.assigneeId === visitorId)).toBe(
      true,
    );
    for (const other of candidates.slice(1))
      expect(engine.getState().candidates[other]?.status).toBe('REJECTED');
    expect(engine.getState().positions[c?.positionId as string]?.status).toBe('FILLED');
    expect(
      (engine.getState().activity[visitorId] ?? []).some((a) => a.type === 'CandidateHired'),
    ).toBe(true);
  });

  it('a rejected candidate leaves the building and is removed', () => {
    const { engine, candidates } = withPosition();
    const cid = candidates[1] as string;
    engine.dispatch({
      type: 'ScheduleInterview',
      candidateId: cid,
      interviewerId: byName(engine, 'Sofia Andrade').id,
      startMinute: at(engine, 0, 9),
    });
    stepTo(engine, at(engine, 0, 9, 40));
    const visitorId = engine.getState().candidates[cid]?.employeeId as string;
    expect(engine.dispatch({ type: 'RejectCandidate', candidateId: cid }).ok).toBe(true);
    stepTo(engine, at(engine, 0, 10, 30));
    expect(engine.getState().employees[visitorId]).toBeUndefined();
  });

  it('dismissing frees the desk and returns tasks to the pool', () => {
    const engine = seeded();
    const diego = byName(engine, 'Diego Nakamura');
    expect(engine.dispatch({ type: 'DismissEmployee', employeeId: diego.id }).ok).toBe(true);
    expect(
      Object.values(engine.getState().tasks).some(
        (t) => t.assigneeId === diego.id && t.status !== 'DONE',
      ),
    ).toBe(false);
    expect(freeWorkstationIds(engine.getState(), INITIAL_LAYOUT)).toContain('ws.eng.4');
    engine.step(60);
    expect(engine.getState().employees[diego.id]).toBeUndefined();
  });

  it('changes department, manager and desk; refuses manager cycles', () => {
    const engine = seeded();
    const helena = byName(engine, 'Helena Prado');
    const bianca = byName(engine, 'Bianca Lopes');
    expect(
      engine.dispatch({
        type: 'UpdateEmployeeAssignment',
        employeeId: helena.id,
        managerId: bianca.id,
      }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_FIELD' } });
    expect(
      engine.dispatch({
        type: 'UpdateEmployeeAssignment',
        employeeId: bianca.id,
        workstationId: 'ws.prd.5',
      }).ok,
    ).toBe(true);
    engine.step(40);
    expect(engine.getState().employees[bianca.id]?.location.slotId).toBe('ws.prd.5.chair#seat');
  });
});

describe('persistence', () => {
  it('a restored snapshot continues exactly like the original', () => {
    const a = seeded('persist');
    a.step(600);
    const restored = SimulationEngine.fromSnapshot(a.snapshot(), {
      layout: INITIAL_LAYOUT,
      wallClock: FIXED_WALL,
    });
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    a.step(900);
    restored.value.step(900);
    expect(JSON.stringify(restored.value.getState())).toBe(JSON.stringify(a.getState()));
  });

  it('migrates a v2 state (office.v1) to the current schema', () => {
    const engine = seeded('mig');
    const s = JSON.parse(JSON.stringify(engine.getState()));
    s.schemaVersion = 2;
    s.layoutId = 'office.v1';
    for (const key of [
      'projects',
      'tasks',
      'meetings',
      'recurringMeetings',
      'recurringDay',
      'agenda',
      'directorTasks',
      'briefingDay',
      'positions',
      'candidates',
      'activity',
    ])
      delete s[key];
    for (const e of Object.values(s.employees) as Record<string, unknown>[]) {
      for (const key of [
        'employment',
        'skills',
        'routine',
        'routineIntent',
        'currentTaskId',
        'meetingId',
        'departing',
      ])
        delete e[key];
    }
    const migrated = migrateState(s);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.value.schemaVersion).toBe(10);
    expect(migrated.value.company?.directorName).toBe('Diretor');
    expect(Object.values(migrated.value.agenda).every((a) => a.source === 'MANUAL')).toBe(true);
    expect(migrated.value.layoutId).toBe('office.v4');
    expect(Object.values(migrated.value.projects).every((p) => p.floorId === 'floor.1')).toBe(true);
    expect(
      Object.values(migrated.value.employees).every((e) => e.employment === 'STAFF' && e.routine),
    ).toBe(true);
    const restored = SimulationEngine.fromSnapshot(
      { kind: 'empresa-virtual/sim-snapshot', state: s },
      { layout: INITIAL_LAYOUT },
    );
    expect(restored.ok).toBe(true);
    if (restored.ok) restored.value.step(120);
  });

  it('migrates v6 by dropping Microsoft (Teams) agenda copies', () => {
    const engine = seeded('mig6');
    const s = JSON.parse(JSON.stringify(engine.getState()));
    s.schemaVersion = 6;
    const base = { kind: 'MEETING', startMinute: 600, durationMinutes: 30, roomId: null };
    const rest = { location: null, meetingId: null, notes: '', link: null, status: 'PLANNED' };
    const extra = { createdAtMinute: 0, remindedAtMinute: null };
    s.agenda = {
      ms: {
        id: 'ms',
        title: 'Teams',
        ...base,
        ...rest,
        source: 'MICROSOFT',
        externalId: 'x',
        ...extra,
      },
      gg: {
        id: 'gg',
        title: 'Google',
        ...base,
        ...rest,
        source: 'GOOGLE',
        externalId: 'y',
        ...extra,
      },
    };
    const migrated = migrateState(s);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.value.schemaVersion).toBe(10);
    expect(Object.keys(migrated.value.agenda)).toEqual(['gg']);
  });

  it('rejects snapshots from the future or garbage', () => {
    const engine = seeded();
    const snap = engine.snapshot();
    const future = { ...snap, state: { ...snap.state, schemaVersion: 99 } };
    expect(SimulationEngine.fromSnapshot(future, { layout: INITIAL_LAYOUT })).toMatchObject({
      ok: false,
      error: { code: 'SCHEMA_MISMATCH' },
    });
    expect(migrateState(null)).toMatchObject({ ok: false, error: { code: 'BAD_SNAPSHOT' } });
  });

  it('keeps activity history bounded and state size reasonable over a week', () => {
    const engine = seeded('week');
    engine.step(7 * 24 * 60);
    const s = engine.getState();
    for (const list of Object.values(s.activity))
      expect(list.length).toBeLessThanOrEqual(ACTIVITY_HISTORY_LIMIT);
    expect(JSON.stringify(s).length).toBeLessThan(1_500_000);
  });
});

describe("the director's real company", () => {
  it('starts with the receptionist, HR and the agent teams, and no fictional data', () => {
    const engine = new SimulationEngine({
      layout: INITIAL_LAYOUT,
      seed: 'real',
      wallClock: FIXED_WALL,
    });
    seedCompany(engine);
    const s = engine.getState();
    expect(s.company?.directorName).toBe('Gabriel Linck');
    const people = Object.values(s.employees).filter((e) => !e.agent);
    expect(people.map((e) => e.name)).toEqual(['Danielly Laise', 'Luana Lima']);
    // 12 in the two dev teams + the accountant (ADR-0015) + 9 in the content house (ADR-0025).
    expect(Object.values(s.employees).filter((e) => e.agent)).toHaveLength(22);
    expect(people[0]?.role).toBe('EXECUTIVE_ASSISTANT');
    expect(people[0]?.workstationId).toBe('ws.reception');
    expect(people[1]?.role).toBe('RECRUITER');
    expect(people[1]?.workstationId).toBe('ws.people');
    expect(Object.keys(s.projects)).toHaveLength(0);
    expect(Object.keys(s.agenda)).toHaveLength(0);
    expect(Object.keys(s.recurringMeetings)).toHaveLength(0);
    // A full day runs without anyone else and the agents invent no work.
    engine.step(24 * 60);
    expect(Object.keys(engine.getState().employees)).toHaveLength(24);
    expect(Object.keys(engine.getState().tasks)).toHaveLength(0);
  });

  it('mirrors an external calendar: upsert, remove stale, keep other sources', () => {
    const engine = seeded();
    const base = {
      externalId: 'g1',
      title: 'Reunião Google',
      startMinute: 120,
      durationMinutes: 30,
      location: null,
      link: 'https://meet.google.com/abc',
      notes: '',
    };
    const sync = (items: (typeof base)[]) =>
      engine.dispatch({
        type: 'SyncExternalAgenda',
        source: 'GOOGLE',
        fromMinute: 0,
        toMinute: 2000,
        items,
      });
    expect(sync([base, { ...base, externalId: 'g2', title: 'Outra', startMinute: 300 }]).ok).toBe(
      true,
    );
    const google = () =>
      Object.values(engine.getState().agenda).filter((a) => a.source === 'GOOGLE');
    expect(google()).toHaveLength(2);
    expect(google().find((a) => a.externalId === 'g1')?.link).toBe('https://meet.google.com/abc');

    // Moved and one deleted upstream.
    expect(sync([{ ...base, startMinute: 150 }]).ok).toBe(true);
    expect(google()).toHaveLength(1);
    expect(google()[0]?.startMinute).toBe(150);

    // Overlapping external events do not block the director's own appointments.
    expect(
      engine.dispatch({
        type: 'AddAgendaItem',
        title: 'Manual',
        kind: 'EVENT',
        startMinute: 150,
        durationMinutes: 30,
      }).ok,
    ).toBe(true);

    // Invalid input changes nothing.
    const before = JSON.stringify(engine.getState().agenda);
    expect(sync([base, base])).toMatchObject({ ok: false, error: { code: 'INVALID_FIELD' } });
    expect(sync([{ ...base, link: 'javascript:alert(1)' }])).toMatchObject({ ok: false });
    expect(JSON.stringify(engine.getState().agenda)).toBe(before);

    expect(engine.dispatch({ type: 'RemoveAgendaSource', source: 'GOOGLE' }).ok).toBe(true);
    expect(google()).toHaveLength(0);
    expect(Object.values(engine.getState().agenda).some((a) => a.title === 'Manual')).toBe(true);
  });
});

describe('two floors (Phase 4.2)', () => {
  const dev = (engine: SimulationEngine) =>
    Object.values(engine.getState().employees).find((e) => e.role === 'BACKEND_DEVELOPER') as {
      id: string;
    };
  const createProject = (engine: SimulationEngine, floorId: 'floor.1' | 'floor.2') => {
    const r = engine.dispatch({
      type: 'CreateProject',
      name: `Projeto ${floorId}`,
      client: null,
      kind: 'INTERNAL',
      floorId,
    });
    expect(r.ok).toBe(true);
    return Object.values(engine.getState().projects).find(
      (p) => p.name === `Projeto ${floorId}`,
    ) as { id: string; floorId: string };
  };

  it('projects default to floor 1 and reject unknown floors', () => {
    const engine = seeded();
    const r = engine.dispatch({ type: 'CreateProject', name: 'X', client: null, kind: 'INTERNAL' });
    expect(r.ok).toBe(true);
    expect(Object.values(engine.getState().projects).every((p) => p.floorId === 'floor.1')).toBe(
      true,
    );
    const bad = engine.dispatch({
      type: 'CreateProject',
      name: 'Y',
      client: null,
      kind: 'INTERNAL',
      floorId: 'floor.9' as 'floor.1',
    });
    expect(bad.ok).toBe(false);
  });

  it('never hands work to someone from another floor', () => {
    const engine = seeded();
    const work = createProject(engine, 'floor.2');
    expect(work.floorId).toBe('floor.2');
    const before = engine.getState();
    const created = engine.dispatch({
      type: 'CreateTask',
      projectId: work.id,
      title: 'Tarefa do trabalho',
      priority: 'HIGH',
      assigneeId: dev(engine).id,
    });
    expect(created).toEqual({
      ok: false,
      error: { code: 'FLOOR_MISMATCH', entityId: dev(engine).id },
    });
    expect(engine.getState()).toEqual(before);

    // Unassigned work-floor tasks are not picked up by floor-1 people, however long we wait.
    expect(
      engine.dispatch({
        type: 'CreateTask',
        projectId: work.id,
        title: 'Tarefa do trabalho',
        priority: 'URGENT',
        assigneeId: null,
        discipline: 'ENGINEERING',
      }).ok,
    ).toBe(true);
    const task = Object.values(engine.getState().tasks).find((t) => t.projectId === work.id);
    if (!task) throw new Error('task');
    if (task.status !== 'TODO')
      engine.dispatch({ type: 'ChangeTaskStatus', taskId: task.id, to: 'TODO' });
    expect(engine.getState().tasks[task.id]?.status).toBe('TODO');
    engine.step(3 * 24 * 60);
    expect(engine.getState().tasks[task.id]?.assigneeId).toBeNull();
    expect(
      engine.dispatch({ type: 'AssignTask', taskId: task.id, assigneeId: dev(engine).id }),
    ).toEqual({ ok: false, error: { code: 'FLOOR_MISMATCH', entityId: dev(engine).id } });
  });

  it('moving someone upstairs drops their floor-1 work and walks them through the elevator', () => {
    const engine = seeded();
    engine.step(10 * 60); // everyone at their desks, with work
    const id = dev(engine).id;
    const open = () =>
      Object.values(engine.getState().tasks).filter(
        (t) => t.assigneeId === id && !['DONE', 'CANCELLED'].includes(t.status),
      );
    expect(open().length).toBeGreaterThan(0);
    const r = engine.dispatch({
      type: 'UpdateEmployeeAssignment',
      employeeId: id,
      workstationId: 'f2.ws.eng.1',
    });
    expect(r.ok).toBe(true);
    expect(open()).toHaveLength(0);
    const at = engine.getState().employees[id];
    if (!at?.movement) {
      engine.dispatch({
        type: 'MoveEmployee',
        employeeId: id,
        destination: { kind: 'WORKSTATION' },
      });
    }
    const rooms = new Set<string>();
    for (let i = 0; i < 200; i++) {
      engine.step(1);
      const e = engine.getState().employees[id];
      if (e?.location.roomId) rooms.add(e.location.roomId);
      if (e?.location.slotId === 'f2.ws.eng.1.chair#seat' && !e.movement) break;
    }
    const e = engine.getState().employees[id];
    expect(e?.location.slotId).toBe('f2.ws.eng.1.chair#seat');
    expect(e?.location.roomId).toBe('f2.room.engineering');
    expect(rooms.has('room.corridor') && rooms.has('f2.room.corridor')).toBe(true);
  });
});
