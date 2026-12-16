export const MEETING_KINDS = [
  'DAILY',
  'PLANNING',
  'REFINEMENT',
  'RETROSPECTIVE',
  'TECHNICAL',
  'ARCHITECTURE',
  'CLIENT',
  'INTERVIEW',
  'MANAGEMENT',
] as const;
export type MeetingKind = (typeof MEETING_KINDS)[number];

export const MEETING_STATUSES = [
  'SCHEDULED',
  'GATHERING',
  'IN_PROGRESS',
  'DONE',
  'CANCELLED',
] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

/** Room kinds where meetings can be booked. */
export const MEETING_ROOM_KINDS = ['MEETING', 'INTERVIEW', 'BOARD'] as const;

export interface Meeting {
  id: string;
  title: string;
  kind: MeetingKind;
  roomId: string;
  /** Absolute simulation minute. */
  startMinute: number;
  durationMinutes: number;
  participantIds: string[];
  /** The director (the user) attends; the assistant calls people in person. */
  withDirector: boolean;
  projectId: string | null;
  status: MeetingStatus;
  createdAtMinute: number;
  /** Assistant walking to call participants (director meetings). */
  callerId: string | null;
  /** Participants were sent to the room. */
  calledAtMinute: number | null;
  startedAtMinute: number | null;
  endedAtMinute: number | null;
  /** Participants present when it started. */
  attendeeIds: string[];
  /** Interview: candidate being interviewed (Phase 4). */
  candidateId: string | null;
  /** Generated from a recurring template, if any. */
  recurringId: string | null;
}

/** Template that creates a meeting on each matching weekday (e.g. dailies). */
export interface RecurringMeeting {
  id: string;
  title: string;
  kind: MeetingKind;
  roomId: string;
  minuteOfDay: number;
  durationMinutes: number;
  participantIds: string[];
  /** 0 = Sunday … 6 = Saturday. */
  weekdays: number[];
  withDirector: boolean;
}

/** Room/participant buffer before a meeting (people arrive a little early). */
export const MEETING_CALL_LEAD = 5;
/** Gathering opens this many minutes before the start; each person leaves in time to arrive. */
export const GATHER_WINDOW = 40;
/** Minutes before the start when the assistant leaves to call people (director meetings). */
export const ASSISTANT_CALL_LEAD = 45;

export function isActiveMeeting(m: { status: MeetingStatus }): boolean {
  return m.status === 'SCHEDULED' || m.status === 'GATHERING' || m.status === 'IN_PROGRESS';
}

/** Overlap test including the gathering lead before each meeting. */
export function meetingsOverlap(
  a: { startMinute: number; durationMinutes: number },
  b: { startMinute: number; durationMinutes: number },
  lead = MEETING_CALL_LEAD,
): boolean {
  return (
    a.startMinute - lead < b.startMinute + b.durationMinutes &&
    b.startMinute - lead < a.startMinute + a.durationMinutes
  );
}
