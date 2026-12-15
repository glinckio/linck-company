import type { TaskPriority } from '../work/work.ts';

/** The director is the user: no avatar, but an agenda and a to-do list kept by the assistant. */
export const AGENDA_KINDS = ['MEETING', 'CLIENT', 'EVENT', 'REMINDER', 'PERSONAL'] as const;
export type AgendaKind = (typeof AGENDA_KINDS)[number];

export const AGENDA_STATUSES = ['PLANNED', 'DONE', 'CANCELLED'] as const;
export type AgendaStatus = (typeof AGENDA_STATUSES)[number];

export interface AgendaItem {
  id: string;
  title: string;
  kind: AgendaKind;
  startMinute: number;
  durationMinutes: number;
  /** Room in the office, when it happens here. */
  roomId: string | null;
  /** Free-text place (e.g. "Online", "Cliente"). */
  location: string | null;
  /** Linked meeting with employees, if any. */
  meetingId: string | null;
  notes: string;
  status: AgendaStatus;
  createdAtMinute: number;
  /** When the assistant reminded the director (null = not yet). */
  remindedAtMinute: number | null;
}

export const DIRECTOR_TASK_STATUSES = ['TODO', 'DONE', 'CANCELLED'] as const;
export type DirectorTaskStatus = (typeof DIRECTOR_TASK_STATUSES)[number];

export interface DirectorTask {
  id: string;
  title: string;
  priority: TaskPriority;
  dueMinute: number | null;
  status: DirectorTaskStatus;
  createdAtMinute: number;
  completedAtMinute: number | null;
}

export function agendaOverlap(
  a: { startMinute: number; durationMinutes: number },
  b: { startMinute: number; durationMinutes: number },
): boolean {
  return (
    a.startMinute < b.startMinute + b.durationMinutes &&
    b.startMinute < a.startMinute + a.durationMinutes
  );
}
