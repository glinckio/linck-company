import type { AgendaItem } from '../../domain/director/director.ts';
import type { Employee, EmployeeStatus } from '../../domain/employees/employee.ts';
import type { Candidate } from '../../domain/hiring/hiring.ts';
import type { Meeting } from '../../domain/meetings/meeting.ts';
import type { Task } from '../../domain/work/work.ts';
import type { WorldLayout } from '../../domain/world/layout.ts';
import type { DeepReadonly } from '../../shared/types.ts';
import { absoluteMinute, MINUTES_PER_DAY, simCalendar } from '../../simulation/clock/sim-time.ts';
import type { SimState } from '../../simulation/engine/sim-state.ts';

type State = DeepReadonly<SimState>;

export function listEmployees(state: State): DeepReadonly<Employee>[] {
  return Object.values(state.employees);
}

export function employeesByDepartment(
  state: State,
  departmentId: string,
): DeepReadonly<Employee>[] {
  return listEmployees(state).filter((e) => e.departmentId === departmentId);
}

export function countByStatus(state: State): Partial<Record<EmployeeStatus, number>> {
  const counts: Partial<Record<EmployeeStatus, number>> = {};
  for (const e of listEmployees(state)) counts[e.status] = (counts[e.status] ?? 0) + 1;
  return counts;
}

export function occupantOfSlot(state: State, slotId: string): string | null {
  return state.occupancy[slotId] ?? null;
}

// --- Phase 3–4 queries ----------------------------------------------------------------

/** Employees of the company (excludes interview candidates visiting). */
export function listStaff(state: State): DeepReadonly<Employee>[] {
  return listEmployees(state).filter((e) => e.employment === 'STAFF' && !e.departing);
}

/** [start, end) absolute minutes of a 0-based day. */
export function dayRange(state: State, day: number): { start: number; end: number } {
  const start = absoluteMinute(state.startDate, day, 0);
  return { start, end: start + MINUTES_PER_DAY };
}

export function currentDay(state: State): number {
  return simCalendar(state.startDate, state.clock.minute).day;
}

export type DirectorDayEntry =
  | { kind: 'AGENDA'; startMinute: number; item: DeepReadonly<AgendaItem> }
  | { kind: 'MEETING'; startMinute: number; meeting: DeepReadonly<Meeting> };

/** The director's commitments of a day: agenda items plus director meetings not on the agenda. */
export function directorDay(state: State, day: number): DirectorDayEntry[] {
  const { start, end } = dayRange(state, day);
  const linked = new Set<string>();
  const out: DirectorDayEntry[] = [];
  for (const item of Object.values(state.agenda)) {
    if (item.meetingId) linked.add(item.meetingId);
    if (item.status === 'CANCELLED' || item.startMinute < start || item.startMinute >= end)
      continue;
    out.push({ kind: 'AGENDA', startMinute: item.startMinute, item });
  }
  for (const m of Object.values(state.meetings)) {
    if (!m.withDirector || linked.has(m.id) || m.status === 'CANCELLED') continue;
    if (m.startMinute < start || m.startMinute >= end) continue;
    out.push({ kind: 'MEETING', startMinute: m.startMinute, meeting: m });
  }
  return out.sort((a, b) => a.startMinute - b.startMinute);
}

export interface PendingApprovals {
  tasks: DeepReadonly<Task>[];
  candidates: DeepReadonly<Candidate>[];
}

export function pendingApprovals(state: State): PendingApprovals {
  return {
    tasks: Object.values(state.tasks).filter(
      (t) => t.status === 'IN_REVIEW' && t.needsDirectorApproval,
    ),
    candidates: Object.values(state.candidates).filter((c) => c.status === 'INTERVIEWED'),
  };
}

export function tasksOf(state: State, employeeId: string): DeepReadonly<Task>[] {
  return Object.values(state.tasks).filter((t) => t.assigneeId === employeeId);
}

export function upcomingMeetingsOf(state: State, employeeId: string): DeepReadonly<Meeting>[] {
  return Object.values(state.meetings)
    .filter(
      (m) =>
        (m.status === 'SCHEDULED' || m.status === 'GATHERING' || m.status === 'IN_PROGRESS') &&
        m.participantIds.includes(employeeId),
    )
    .sort((a, b) => a.startMinute - b.startMinute);
}

/** Desks that can be given to a new hire or a desk change (not reserved, no owner). */
export function freeWorkstationIds(state: State, layout: DeepReadonly<WorldLayout>): string[] {
  const owned = new Set(Object.values(state.employees).map((e) => e.workstationId));
  return layout.workstations.filter((w) => !w.reserved && !owned.has(w.id)).map((w) => w.id);
}
