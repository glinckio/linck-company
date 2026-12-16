import type { TaskPriority } from '../work/work.ts';

/** The director is the user: no avatar, but an agenda and a to-do list kept by the assistant. */
export const AGENDA_KINDS = ['MEETING', 'CLIENT', 'EVENT', 'REMINDER', 'PERSONAL'] as const;
export type AgendaKind = (typeof AGENDA_KINDS)[number];

/** Where an agenda item came from. External items are read-only copies of the real calendar. */
export const AGENDA_SOURCES = ['MANUAL', 'GOOGLE', 'MICROSOFT'] as const;
export type AgendaSource = (typeof AGENDA_SOURCES)[number];
export type ExternalAgendaSource = Exclude<AgendaSource, 'MANUAL'>;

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
  /** Video call / event link (Meet, Teams…) or any URL the director typed. */
  link: string | null;
  source: AgendaSource;
  /** Id of the event in the external calendar (null for manual items). */
  externalId: string | null;
  status: AgendaStatus;
  createdAtMinute: number;
  /** When the assistant reminded the director (null = not yet). */
  remindedAtMinute: number | null;
}

/** One event read from an external calendar, already converted to simulation minutes. */
export interface ExternalAgendaEntry {
  externalId: string;
  title: string;
  startMinute: number;
  durationMinutes: number;
  location: string | null;
  link: string | null;
  notes: string;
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
