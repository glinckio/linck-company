import { routineFor, routineIntentAt } from '../../domain/employees/routine.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import { simCalendar } from '../clock/sim-time.ts';
import { SIM_STATE_SCHEMA_VERSION, type SimState } from './sim-state.ts';

export type MigrationError =
  | { readonly code: 'BAD_SNAPSHOT' }
  | { readonly code: 'SCHEMA_MISMATCH'; readonly expected: number; readonly actual: number };

type Json = Record<string, unknown>;

/** v2 → v3: work, meetings, director agenda, hiring and activity (Phases 3–4). */
function v2ToV3(s: Json): Json {
  const startDate = s.startDate as string;
  const clock = s.clock as { minute: number };
  const cal = simCalendar(startDate, clock.minute);
  const employees = (s.employees ?? {}) as Record<string, Json>;
  for (const e of Object.values(employees)) {
    const routine = routineFor(e.id as string);
    e.employment = 'STAFF';
    e.skills = [];
    e.routine = routine;
    e.routineIntent = routineIntentAt(routine, cal.weekday, cal.hour * 60 + cal.minute);
    e.currentTaskId = null;
    e.meetingId = null;
    e.departing = false;
    const movement = e.movement as Json | null;
    if (movement) movement.exits = false;
  }
  return {
    ...s,
    // office.v2 only adds desks to office.v1 (all v1 ids still exist).
    layoutId: s.layoutId === 'office.v1' ? 'office.v2' : s.layoutId,
    schemaVersion: 3,
    projects: {},
    tasks: {},
    meetings: {},
    recurringMeetings: {},
    recurringDay: -1,
    agenda: {},
    directorTasks: {},
    briefingDay: -1,
    positions: {},
    candidates: {},
    activity: {},
  };
}

/** v3 → v4: director name, agenda sources (manual / Google / Microsoft) and links. */
function v3ToV4(s: Json): Json {
  const company = s.company as Json | null;
  const agenda = (s.agenda ?? {}) as Record<string, Json>;
  for (const item of Object.values(agenda)) {
    item.link = null;
    item.source = 'MANUAL';
    item.externalId = null;
  }
  return {
    ...s,
    company: company ? { ...company, directorName: 'Diretor' } : company,
    schemaVersion: 4,
  };
}

/** v4 → v5: two-floor building. office.v3 keeps every office.v2 id on floor 1. */
function v4ToV5(s: Json): Json {
  const projects = (s.projects ?? {}) as Record<string, Json>;
  for (const p of Object.values(projects)) p.floorId = 'floor.1';
  return {
    ...s,
    layoutId: s.layoutId === 'office.v2' ? 'office.v3' : s.layoutId,
    schemaVersion: 5,
  };
}

/** v5 → v6: job positions may be run by an HR employee (`recruiterId`). */
function v5ToV6(s: Json): Json {
  const positions = (s.positions ?? {}) as Record<string, Json>;
  for (const p of Object.values(positions)) p.recruiterId = null;
  return { ...s, schemaVersion: 6 };
}

/** v6 → v7: the Microsoft/Teams calendar was dropped; its read-only copies go away. */
function v6ToV7(s: Json): Json {
  const agenda = (s.agenda ?? {}) as Record<string, Json>;
  const kept = Object.fromEntries(
    Object.entries(agenda).filter(([, item]) => item.source !== 'MICROSOFT'),
  );
  return { ...s, agenda: kept, schemaVersion: 7 };
}

/** v7 → v8: AI-agent employees (`agent`) and project repositories (ADR-0014). */
function v7ToV8(s: Json): Json {
  const employees = (s.employees ?? {}) as Record<string, Json>;
  for (const e of Object.values(employees)) e.agent = null;
  const projects = (s.projects ?? {}) as Record<string, Json>;
  for (const p of Object.values(projects)) p.repository = null;
  return { ...s, schemaVersion: 8 };
}

/** v8 → v9: agents report what they are doing (ADR-0014 stage 4). */
function v8ToV9(s: Json): Json {
  const employees = (s.employees ?? {}) as Record<string, Json>;
  for (const e of Object.values(employees)) {
    const agent = e.agent as Json | null;
    if (agent) agent.activity = null;
  }
  return { ...s, schemaVersion: 9 };
}

/** v9 → v10: third floor (ADR-0025). office.v4 keeps every office.v3 id. */
function v9ToV10(s: Json): Json {
  return {
    ...s,
    layoutId: s.layoutId === 'office.v3' ? 'office.v4' : s.layoutId,
    schemaVersion: 10,
  };
}

const MIGRATIONS: Record<number, (s: Json) => Json> = {
  2: v2ToV3,
  3: v3ToV4,
  4: v4ToV5,
  5: v5ToV6,
  6: v6ToV7,
  7: v7ToV8,
  8: v8ToV9,
  9: v9ToV10,
};

/**
 * Upgrades a persisted state to the current schema, one version at a time. Never mutates
 * the input. Layout changes are not migrated here (see SimulationEngine.fromSnapshot).
 */
export function migrateState(raw: unknown): Result<SimState, MigrationError> {
  if (typeof raw !== 'object' || raw === null) return err({ code: 'BAD_SNAPSHOT' });
  let s = JSON.parse(JSON.stringify(raw)) as Json;
  if (typeof s.schemaVersion !== 'number') return err({ code: 'BAD_SNAPSHOT' });
  let version: number = s.schemaVersion;
  while (version < SIM_STATE_SCHEMA_VERSION) {
    const step = MIGRATIONS[version];
    if (!step)
      return err({ code: 'SCHEMA_MISMATCH', expected: SIM_STATE_SCHEMA_VERSION, actual: version });
    s = step(s);
    version = s.schemaVersion as number;
  }
  if (version !== SIM_STATE_SCHEMA_VERSION) {
    return err({ code: 'SCHEMA_MISMATCH', expected: SIM_STATE_SCHEMA_VERSION, actual: version });
  }
  return ok(s as unknown as SimState);
}
