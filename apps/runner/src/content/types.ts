import type { UploadRecord } from '../youtube/index.ts';
import type { AgentRef } from './roles.ts';

/** The content house (ADR-0025): one video cycle, persisted as-is and sent to the web app. */

export const CONTENT_STEPS = [
  'RESEARCH',
  'TOPIC',
  'SCRIPT',
  'STORYBOARD',
  'PRODUCTION',
  'THUMBNAIL',
  'RENDER',
  'QA',
] as const;
export type ContentStepKind = (typeof CONTENT_STEPS)[number];

export const CYCLE_STATUSES = [
  'RESEARCHING',
  'SCRIPTING',
  'STORYBOARDING',
  'PRODUCING',
  'RENDERING',
  'QA',
  'AWAITING_APPROVAL',
  'APPROVED',
  'UPLOADING',
  /** On YouTube, private. Closes when it goes public or the director ends it. */
  'UPLOADED',
  /** On YouTube with its hour set: nothing left to do but wait. */
  'SCHEDULED',
  'COMPLETED',
  'PAUSED',
  'BLOCKED',
  'FAILED',
  'REJECTED',
  'CANCELLED',
] as const;
export type CycleStatus = (typeof CYCLE_STATUSES)[number];

/** Statuses in which a step is being worked on. */
export const WORKING: readonly CycleStatus[] = [
  'RESEARCHING',
  'SCRIPTING',
  'STORYBOARDING',
  'PRODUCING',
  'RENDERING',
  'QA',
];
/** Only these free the single-video lock. A failed or approved video still holds it. */
/** These free the slot for the next video. */
export const CLOSED: readonly CycleStatus[] = ['SCHEDULED', 'COMPLETED', 'REJECTED', 'CANCELLED'];

export const STEP_STATUS: Readonly<Record<ContentStepKind, CycleStatus>> = {
  RESEARCH: 'RESEARCHING',
  TOPIC: 'RESEARCHING',
  SCRIPT: 'SCRIPTING',
  STORYBOARD: 'STORYBOARDING',
  PRODUCTION: 'PRODUCING',
  THUMBNAIL: 'PRODUCING',
  RENDER: 'RENDERING',
  QA: 'QA',
};

export interface CycleStep {
  kind: ContentStepKind;
  status: 'PENDING' | 'RUNNING' | 'DONE';
  /** How many times it ran (corrections, director's adjustments, restarts). */
  attempts: number;
  startedAt: string | null;
  finishedAt: string | null;
  note: string | null;
}

export interface Topic {
  title: string;
  /** Why this subject, now. */
  reason: string;
  references: Array<{ title: string; url: string }>;
}

export interface QaReport {
  passed: boolean;
  checks: Array<{ name: string; ok: boolean; detail: string }>;
}

/** Files live in `<dataDir>/content-files/<cycleId>/`; only their names are stored. */
export interface VideoPackage {
  version: number;
  videoFile: string;
  thumbnailFile: string;
  title: string;
  description: string;
  durationSeconds: number;
}

export interface Usage {
  aiCalls: number;
  voiceChars: number;
  /** What ElevenLabs charged. Missing in videos made before it was recorded. */
  voiceCredits?: number;
  costUsd: number;
  workMs: number;
  corrections: number;
}

export interface Limits {
  aiCalls: number;
  voiceChars: number;
  costUsd: number;
  workMinutes: number;
  corrections: number;
}

export interface ContentCycle {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: CycleStatus;
  /** Made by the demo producer: a rehearsal, never published. */
  demo: boolean;
  startedBy: 'DIRECTOR' | 'SCHEDULE';
  /** Subject asked for by the director; null lets the team choose. */
  requestedTopic: string | null;
  topic: Topic | null;
  script: string | null;
  steps: CycleStep[];
  video: VideoPackage | null;
  /** Fingerprint of video + thumbnail + title + description, as last produced. */
  hash: string | null;
  approval: { hash: string; at: string } | null;
  /** Sending to YouTube. Missing in videos made before stage 4. */
  upload?: UploadRecord | null;
  qa: QaReport | null;
  /** The director's last adjustment request, read by the redone steps. */
  comment: string | null;
  usage: Usage;
  limits: Limits;
  /** Why it stopped (blocked, failed, rejected), for the director. */
  error: string | null;
  log: Array<{ at: string; text: string }>;
}

export type ContentTeam = Readonly<Record<string, AgentRef>>;

export interface ContentSettings {
  id: 'settings';
  createdAt: string;
  updatedAt: string;
  /** Starts a video by itself on schedule. Off until the director turns it on. */
  enabled: boolean;
  intervalDays: number;
  /** HH:MM, America/Sao_Paulo. */
  time: string;
  /** Usual hour of release, HH:MM, America/Sao_Paulo. */
  publishTime: string;
  nextAt: string | null;
  limits: Limits;
  /** Who shows each role on the 3rd floor (sent by the app). */
  team: ContentTeam | null;
}

export const DEFAULT_LIMITS: Limits = {
  aiCalls: 20,
  voiceChars: 6000,
  // Runs on the director's own subscription: this only stops a runaway (his call, 2026-12-22).
  costUsd: 20,
  workMinutes: 180,
  corrections: 2,
};
