import type { Floor } from '../types.ts';

/**
 * Meetings the system listens to (ADR-0019): the director talks, the browser transcribes
 * (ElevenLabs), the runner keeps the transcript and, later, the agents' insights.
 */
/** PROJECT: an existing project. LEAD: a possible new client (pitch or discovery: the
 * objective says which, and the conversation may go either way). */
export const MEETING_KINDS = ['PROJECT', 'LEAD'] as const;
export type MeetingKind = (typeof MEETING_KINDS)[number];

export const MEETING_STATUSES = ['SCHEDULED', 'LIVE', 'ENDED', 'CANCELLED'] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

export const SPEAKERS = ['ME', 'CLIENT'] as const;
export type Speaker = (typeof SPEAKERS)[number];

export interface Segment {
  /** S1, S2…: stable, in arrival order. */
  id: string;
  speaker: Speaker;
  /** A name for the client side when diarization tells voices apart ("Cliente 2"). */
  label: string | null;
  text: string;
  /** Milliseconds since the meeting started (browser clock). */
  atMs: number;
  receivedAt: string;
}

export interface MeetingRequest {
  floorId: Floor;
  kind: MeetingKind;
  title: string;
  /** PROJECT: the existing project. */
  projectId: string | null;
  projectName: string | null;
  repository: string | null;
  /** LEAD_*: who the director is talking to. */
  clientName: string | null;
  objective: string;
  context: string;
  agenda: string[];
  /** When it happens (ISO with offset) and for how long. */
  scheduledAt: string;
  durationMinutes: number;
}

/** Where the receptionist put it: the director's Google Calendar, or the office agenda. */
export interface MeetingCalendar {
  source: 'GOOGLE' | 'LOCAL';
  eventId: string | null;
  link: string | null;
}

export const INSIGHT_KINDS = ['question', 'alert'] as const;
export type InsightKind = (typeof INSIGHT_KINDS)[number];

/** A short hint for the director during the call (ADR-0019 part B). */
export interface Insight {
  /** I1, I2…: stable, in creation order. */
  id: string;
  kind: InsightKind;
  title: string;
  body: string;
  /** Lines (S…) that led to it. */
  sourceIds: string[];
  /** Set when the conversation answered or settled it. */
  resolution: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

/** The live helper's state: what it read and how far the objective is. */
export interface MeetingAssist {
  /** Lines already read (the next run starts after them). */
  cursor: number;
  /** What the objective still needs; null before the first run. */
  pending: string[] | null;
  /** When the helper saw the objective as reached. */
  objectiveReachedAt: string | null;
  busy: boolean;
  lastRunAt: string | null;
  error: string | null;
}

/** The preparation note written before the call. */
export interface MeetingBriefing {
  status: 'RUNNING' | 'READY' | 'FAILED';
  text: string | null;
  error: string | null;
  at: string;
}

/**
 * The minutes written when the meeting ends (ADR-0019 part C). `PLAN`: a plan objective for the
 * existing project, or for a new project when the scope was agreed. `PROPOSAL`: a new client
 * not closed yet — the text carries how to close it and a proposal draft.
 */
export interface MeetingMinutes {
  status: 'RUNNING' | 'READY' | 'FAILED';
  text: string | null;
  outcome: 'PLAN' | 'PROPOSAL' | null;
  /** The objective to hand to the PO (ADR-0016), when the outcome is a plan. */
  planGoal: string | null;
  error: string | null;
  at: string;
}

export interface Meeting extends MeetingRequest {
  id: string;
  status: MeetingStatus;
  segments: Segment[];
  calendar: MeetingCalendar | null;
  insights: Insight[];
  assist: MeetingAssist;
  briefing: MeetingBriefing | null;
  minutes: MeetingMinutes | null;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  endedAt: string | null;
}

export const MAX_SEGMENTS = 5000;
export const MAX_SEGMENT_TEXT = 2000;
export const MAX_BATCH = 50;
export const MAX_INSIGHTS = 60;
/** New insights one run may add. */
export const MAX_NEW_INSIGHTS = 3;
export const MAX_BRIEFING = 20_000;
export const MAX_MINUTES = 30_000;
/** Plans take goals up to 5000 characters. */
export const MAX_PLAN_GOAL = 5000;

export const emptyAssist = (): MeetingAssist => ({
  cursor: 0,
  pending: null,
  objectiveReachedAt: null,
  busy: false,
  lastRunAt: null,
  error: null,
});
