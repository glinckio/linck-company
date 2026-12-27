import type { Company } from '../../domain/company/company.ts';
import type { Department } from '../../domain/departments/department.ts';
import type { AgendaItem, DirectorTask } from '../../domain/director/director.ts';
import type { Employee } from '../../domain/employees/employee.ts';
import type { Candidate, JobPosition } from '../../domain/hiring/hiring.ts';
import type { Meeting, RecurringMeeting } from '../../domain/meetings/meeting.ts';
import type { Project, Task } from '../../domain/work/work.ts';
import type { CoreEvent } from '../../events/core-events.ts';
import type { Sequences } from '../../shared/sequences.ts';
import type { ClockState } from '../clock/sim-time.ts';

/**
 * v2 (Phase 2): employees gained position, heading and movement.
 * v3 (Phases 3–4): routine, tasks, projects, meetings, director agenda, hiring, activity.
 * v4 (Phase 4.1): director name, external agenda sources.
 * v5 (Phase 4.2): two-floor building (office.v3); projects belong to a floor.
 * v10 (ADR-0025): third floor, the content house (office.v4).
 */
export const SIM_STATE_SCHEMA_VERSION = 10;

/** Compact copy of an event kept in an employee's activity history. */
export type ActivityEntry = Pick<CoreEvent, 'id' | 'type' | 'simMinute' | 'entityId' | 'payload'>;

export const ACTIVITY_HISTORY_LIMIT = 40;

/**
 * Entire business state. Must stay JSON-serializable (no classes, Maps, Dates or functions)
 * so it can be snapshotted, persisted and restored deterministically.
 */
export interface SimState {
  schemaVersion: number;
  layoutId: string;
  startDate: string;
  clock: ClockState;
  rngState: number;
  sequences: Sequences;
  eventSequence: number;
  company: Company | null;
  departments: Record<string, Department>;
  employees: Record<string, Employee>;
  /** slotId → employeeId (occupied, or reserved by someone walking there). */
  occupancy: Record<string, string>;
  projects: Record<string, Project>;
  tasks: Record<string, Task>;
  meetings: Record<string, Meeting>;
  recurringMeetings: Record<string, RecurringMeeting>;
  /** Last day index for which recurring meetings were instantiated. */
  recurringDay: number;
  agenda: Record<string, AgendaItem>;
  directorTasks: Record<string, DirectorTask>;
  /** Last day index the assistant prepared the daily briefing. */
  briefingDay: number;
  positions: Record<string, JobPosition>;
  candidates: Record<string, Candidate>;
  /** employeeId → most recent relevant events (oldest first). */
  activity: Record<string, ActivityEntry[]>;
}
