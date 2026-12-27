import type { Role } from '@empresa/core';
import { call, RunnerError } from './runner-api.ts';

/** Client of the runner's content house (ADR-0025, `apps/runner/src/content`). */

export type ContentStepKind =
  'RESEARCH' | 'TOPIC' | 'SCRIPT' | 'STORYBOARD' | 'PRODUCTION' | 'THUMBNAIL' | 'RENDER' | 'QA';

export type CycleStatus =
  | 'RESEARCHING'
  | 'SCRIPTING'
  | 'STORYBOARDING'
  | 'PRODUCING'
  | 'RENDERING'
  | 'QA'
  | 'AWAITING_APPROVAL'
  | 'APPROVED'
  | 'UPLOADING'
  | 'UPLOADED'
  | 'SCHEDULED'
  | 'COMPLETED'
  | 'PAUSED'
  | 'BLOCKED'
  | 'FAILED'
  | 'REJECTED'
  | 'CANCELLED';

/** The open video in one line, read with the avatars' activity. */
export interface ContentBrief {
  id: string;
  status: CycleStatus;
  title: string;
  demo: boolean;
}

export interface ContentLimits {
  aiCalls: number;
  voiceChars: number;
  costUsd: number;
  workMinutes: number;
  corrections: number;
}

export type Visibility = 'private' | 'public';

/** The approved version on its way to (or already on) YouTube. */
export interface VideoUpload {
  channelTitle: string;
  videoId: string | null;
  uploadedAt: string | null;
  /** What was asked for; `privacy` is what YouTube says. */
  visibility?: Visibility;
  /** The hour asked for; `publishAt` is what YouTube says. */
  releaseAt?: string | null;
  privacy: string | null;
  publishAt: string | null;
  processing: string | null;
  thumbnail: 'PENDING' | 'DONE' | 'FAILED';
  thumbnailError: string | null;
  publishedAt: string | null;
  error: string | null;
}

/** The channel's connection. The keys stay in the runner. */
export interface Publishing {
  connected: boolean;
  /** The rest is missing on an older runner. */
  configured?: boolean;
  channel?: { id: string; title: string; handle: string | null } | null;
  analytics?: boolean;
  connectedAt?: string | null;
  error?: string | null;
  redirectUrl?: string | null;
}

export interface ChannelReport {
  subscribers: number;
  views: number;
  videoCount: number;
  videos: Array<{
    id: string;
    title: string;
    /** Missing on an older runner. */
    thumbnail?: string | null;
    publishedAt: string | null;
    privacy: string;
    publishAt?: string | null;
    views: number;
    likes: number;
    comments: number;
    watchedPercent: number | null;
    subscribers: number | null;
  }>;
  analyticsError: string | null;
  /** What the numbers show, in sentences. Missing on an older runner. */
  lessons?: string[];
  checkedAt: string;
}

/** When a video may go public: two days between releases, posts by hand included. */
export interface ReleaseWindow {
  now: boolean;
  blockedBy: string | null;
  suggestedAt: string;
}

export interface ContentCycle {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: CycleStatus;
  demo: boolean;
  startedBy: 'DIRECTOR' | 'SCHEDULE';
  requestedTopic: string | null;
  topic: {
    title: string;
    reason: string;
    references: Array<{ title: string; url: string }>;
  } | null;
  script: string | null;
  steps: Array<{
    kind: ContentStepKind;
    status: 'PENDING' | 'RUNNING' | 'DONE';
    attempts: number;
    startedAt: string | null;
    finishedAt: string | null;
    note: string | null;
  }>;
  video: { version: number; title: string; description: string; durationSeconds: number } | null;
  hash: string | null;
  approval: { hash: string; at: string } | null;
  /** Missing on an older runner or before the first send. */
  upload?: VideoUpload | null;
  qa: { passed: boolean; checks: Array<{ name: string; ok: boolean; detail: string }> } | null;
  comment: string | null;
  usage: {
    aiCalls: number;
    voiceChars: number;
    voiceCredits?: number;
    costUsd: number;
    workMs: number;
    corrections: number;
  };
  limits: ContentLimits;
  error: string | null;
  log: Array<{ at: string; text: string }>;
}

export interface ContentSettings {
  enabled: boolean;
  intervalDays: number;
  time: string;
  /** Usual hour of release. Missing on an older runner. */
  publishTime?: string;
  nextAt: string | null;
  limits: ContentLimits;
}

type Price = { amount: number; currency: string };

/** ElevenLabs balance, read by the runner (the key never reaches the browser). */
export interface VoiceView {
  configured: boolean;
  credits: {
    tier: string;
    status: string;
    used: number;
    limit: number;
    remaining: number;
    resetsAt: string | null;
    canExceed: boolean;
    unitPrice: Price | null;
  } | null;
  error: string | null;
  checkedAt: string | null;
  perVideo: { credits: number; measured: boolean; price: Price | null };
  videosLeft: number | null;
  low: boolean;
}

/** Few credits left for the channel's voice. */
export interface VoiceAlert {
  remaining: number;
  videosLeft: number;
}

export interface ContentView {
  /** Missing on an older runner. */
  voice?: VoiceView | null;
  producer: { demo: boolean; unavailable: string | null };
  publishing: Publishing;
  settings: ContentSettings;
  cycles: ContentCycle[];
}

export type ContentTeam = Partial<Record<Role, { employeeId: string; agentName: string }>>;

export const readContent = (base: string, token: string) =>
  call<ContentView>(base, '/content', token);

export const startContent = (
  base: string,
  token: string,
  body: { team: ContentTeam; topic: string },
) => call<{ cycle: ContentCycle }>(base, '/content/cycles', token, { method: 'POST', body });

export type CycleAction =
  | { action: 'approve'; hash: string }
  | { action: 'revise'; comment: string; from: ContentStepKind }
  | { action: 'metadata'; title: string; description: string }
  | { action: 'reject'; reason: string }
  | { action: 'publish'; hash: string; visibility: Visibility; publishAt?: string }
  | { action: 'pause' | 'resume' | 'cancel' | 'finish' };

export const contentAction = (
  base: string,
  token: string,
  id: string,
  { action, ...body }: CycleAction,
) =>
  call<{ cycle: ContentCycle }>(
    base,
    `/content/cycles/${encodeURIComponent(id)}/${action}`,
    token,
    { method: 'POST', body },
  );

export const saveContentSettings = (
  base: string,
  token: string,
  body: Partial<Omit<ContentSettings, 'nextAt'>> & { team?: ContentTeam },
) =>
  call<{ settings: ContentSettings }>(base, '/content/settings', token, { method: 'POST', body });

/** Address of Google's consent page, good for one use. */
export const connectYouTube = (base: string, token: string) =>
  call<{ url: string }>(base, '/youtube/connect', token, { method: 'POST', body: {} });

export const disconnectYouTube = (base: string, token: string) =>
  call<{ revoked: boolean }>(base, '/youtube/disconnect', token, { method: 'POST', body: {} });

export const readChannel = (base: string, token: string, refresh: boolean) =>
  call<ChannelReport>(base, `/youtube/channel${refresh ? '?refresh=1' : ''}`, token);

export const readRelease = (base: string, token: string) =>
  call<ReleaseWindow>(base, '/content/release', token);

/** The file itself: fetched with the token in the header, never in the URL. */
export async function readMedia(
  base: string,
  token: string,
  id: string,
  which: 'video' | 'thumbnail',
  signal: AbortSignal,
): Promise<Blob> {
  const res = await fetch(`${base}/content/cycles/${encodeURIComponent(id)}/${which}`, {
    headers: { authorization: `Bearer ${token}` },
    signal,
  });
  if (!res.ok) throw new RunnerError(`O runner respondeu ${res.status}.`);
  return res.blob();
}
