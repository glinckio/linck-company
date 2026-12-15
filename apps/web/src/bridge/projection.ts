import {
  type ActivityEntry,
  type AgendaItem,
  type Candidate,
  type CoreEvent,
  type DeepReadonly,
  type Department,
  type DirectorTask,
  type Employee,
  formatSimClock,
  type JobPosition,
  type Meeting,
  type Project,
  type SimSpeed,
  type SimState,
  simCalendar,
  type Task,
} from '@empresa/core';

/**
 * UI-facing projection of the engine state. Plain, immutable, rebuilt only when the
 * engine revision changes (≤ a few times per second), never per frame.
 */
export interface SimView {
  revision: number;
  companyName: string;
  directorName: string;
  clockLabel: string;
  startDate: string;
  minute: number;
  day: number;
  speed: SimSpeed;
  paused: boolean;
  departments: readonly DeepReadonly<Department>[];
  /** Staff and visitors (interview candidates) in the building or on their way. */
  employees: readonly DeepReadonly<Employee>[];
  projects: readonly DeepReadonly<Project>[];
  tasks: readonly DeepReadonly<Task>[];
  meetings: readonly DeepReadonly<Meeting>[];
  agenda: readonly DeepReadonly<AgendaItem>[];
  directorTasks: readonly DeepReadonly<DirectorTask>[];
  positions: readonly DeepReadonly<JobPosition>[];
  candidates: readonly DeepReadonly<Candidate>[];
  activity: Readonly<Record<string, readonly DeepReadonly<ActivityEntry>[]>>;
  recentEvents: readonly CoreEvent[];
}

export const EMPTY_VIEW: SimView = {
  revision: -1,
  companyName: '',
  directorName: '',
  clockLabel: '',
  startDate: '',
  minute: 0,
  day: 0,
  speed: 1,
  paused: false,
  departments: [],
  employees: [],
  projects: [],
  tasks: [],
  meetings: [],
  agenda: [],
  directorTasks: [],
  positions: [],
  candidates: [],
  activity: {},
  recentEvents: [],
};

const copyAll = <T extends object>(record: Readonly<Record<string, T>>): T[] =>
  Object.values(record).map((x) => ({ ...x }));

export function projectState(
  state: DeepReadonly<SimState>,
  revision: number,
  recentEvents: readonly CoreEvent[],
  maxEvents = 40,
): SimView {
  return {
    revision,
    companyName: state.company?.name ?? '—',
    directorName: state.company?.directorName ?? '—',
    clockLabel: formatSimClock(state.startDate, state.clock.minute),
    startDate: state.startDate,
    minute: state.clock.minute,
    day: simCalendar(state.startDate, state.clock.minute).day,
    speed: state.clock.speed,
    paused: state.clock.paused,
    // Structural copies so React never sees engine-owned objects mutate under it.
    departments: copyAll(state.departments),
    employees: Object.values(state.employees).map((e) => ({
      ...e,
      location: { ...e.location },
      position: { ...e.position },
      movement: e.movement ? { ...e.movement } : null,
    })),
    projects: copyAll(state.projects),
    tasks: Object.values(state.tasks).map((t) => ({ ...t, history: [...t.history] })),
    meetings: Object.values(state.meetings).map((m) => ({
      ...m,
      participantIds: [...m.participantIds],
      attendeeIds: [...m.attendeeIds],
    })),
    agenda: copyAll(state.agenda),
    directorTasks: copyAll(state.directorTasks),
    positions: Object.values(state.positions).map((p) => ({
      ...p,
      candidateIds: [...p.candidateIds],
    })),
    candidates: copyAll(state.candidates),
    activity: Object.fromEntries(
      Object.entries(state.activity).map(([id, list]) => [id, [...list]]),
    ),
    recentEvents: recentEvents.slice(-maxEvents).reverse(),
  };
}
