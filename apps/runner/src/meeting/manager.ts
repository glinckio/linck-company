import { randomUUID } from 'node:crypto';
import { JsonStore } from '../json-store.ts';
import {
  emptyAssist,
  type Insight,
  type InsightKind,
  MAX_INSIGHTS,
  MAX_NEW_INSIGHTS,
  MAX_SEGMENTS,
  type Meeting,
  type MeetingBriefing,
  type MeetingCalendar,
  type MeetingMinutes,
  type MeetingRequest,
} from './types.ts';
import type { SegmentInput } from './validate.ts';

export type MeetingError = 'NOT_FOUND' | 'BAD_STATE' | 'FULL';

/** What one run of the live helper read and concluded. */
export interface AssistOutcome {
  /** Lines read (the meeting's segment count when the run started). */
  cursor: number;
  pending: string[];
  resolved: { id: string; resolution: string }[];
  insights: { kind: InsightKind; title: string; body: string; sourceIds: string[] }[];
}

const sameTitle = (a: string, b: string) =>
  a.toLocaleLowerCase('pt-BR').replace(/\W+/g, '') ===
  b.toLocaleLowerCase('pt-BR').replace(/\W+/g, '');

/** A meeting without its transcript, for lists. */
export type MeetingSummary = Omit<Meeting, 'segments'> & { segmentCount: number };

const summary = ({ segments, ...m }: Meeting): MeetingSummary => ({
  ...m,
  segmentCount: segments.length,
});

/**
 * Meetings and their transcripts (ADR-0019). Lines arrive in batches from the browser; each
 * meeting's changes go through a queue so batches never interleave.
 */
export class MeetingManager {
  private readonly store: JsonStore<Meeting>;
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(dataDir: string) {
    this.store = new JsonStore<Meeting>(dataDir, 'meetings');
  }

  async load(): Promise<void> {
    for (const m of await this.store.load()) {
      // Older records, and work cut short by a restart.
      const stale =
        !m.assist ||
        m.assist.busy ||
        m.briefing?.status === 'RUNNING' ||
        m.minutes?.status === 'RUNNING' ||
        !m.insights ||
        m.minutes === undefined;
      m.insights ??= [];
      m.assist = { ...emptyAssist(), ...m.assist, busy: false };
      m.briefing ??= null;
      m.minutes ??= null;
      if (m.minutes?.status === 'RUNNING') {
        m.minutes = { ...m.minutes, status: 'FAILED', error: 'o runner reiniciou no meio' };
      }
      if (m.briefing?.status === 'RUNNING') {
        m.briefing = { ...m.briefing, status: 'FAILED', error: 'o runner reiniciou no meio' };
      }
      if (stale) await this.store.save(m);
    }
  }

  /** Meetings being listened to, whole (the live helper reads them). */
  live(): Meeting[] {
    return this.store.list().filter((m) => m.status === 'LIVE');
  }

  raw(id: string): Meeting | undefined {
    return this.store.get(id);
  }

  list(limit = 50): MeetingSummary[] {
    return this.store.list().slice(0, limit).map(summary);
  }

  /** The meeting with the lines after `after` (how many the caller already has). */
  get(id: string, after = 0): (MeetingSummary & { segments: Meeting['segments'] }) | null {
    const m = this.store.get(id);
    if (!m) return null;
    return { ...summary(m), segments: m.segments.slice(Math.max(0, after)) };
  }

  async create(request: MeetingRequest): Promise<Meeting> {
    const now = new Date().toISOString();
    const meeting: Meeting = {
      ...request,
      id: `mtg_${randomUUID().slice(0, 12)}`,
      status: 'SCHEDULED',
      segments: [],
      calendar: null,
      insights: [],
      assist: emptyAssist(),
      briefing: null,
      minutes: null,
      createdAt: now,
      updatedAt: now,
      startedAt: null,
      endedAt: null,
    };
    await this.store.save(meeting);
    return meeting;
  }

  private change<T>(id: string, fn: (m: Meeting) => T | MeetingError): Promise<T | MeetingError> {
    const previous = this.queues.get(id) ?? Promise.resolve();
    const next = previous.then(async () => {
      const m = this.store.get(id);
      if (!m) return 'NOT_FOUND' as const;
      const result = fn(m);
      if (result !== 'NOT_FOUND' && result !== 'BAD_STATE' && result !== 'FULL') {
        await this.store.save(m);
      }
      return result;
    });
    this.queues.set(
      id,
      next.catch(() => undefined),
    );
    return next;
  }

  /** Starts listening. Starting a live meeting again is fine (a reloaded page). */
  start(id: string) {
    return this.change(id, (m) => {
      if (m.status === 'LIVE') return summary(m);
      if (m.status !== 'SCHEDULED') return 'BAD_STATE';
      m.status = 'LIVE';
      m.startedAt = new Date().toISOString();
      return summary(m);
    });
  }

  addSegments(id: string, lines: SegmentInput[]) {
    return this.change(id, (m) => {
      if (m.status !== 'LIVE') return 'BAD_STATE';
      if (m.segments.length + lines.length > MAX_SEGMENTS) return 'FULL';
      const now = new Date().toISOString();
      for (const l of lines) {
        m.segments.push({ id: `S${m.segments.length + 1}`, ...l, receivedAt: now });
      }
      return { count: m.segments.length };
    });
  }

  end(id: string) {
    return this.change(id, (m) => {
      if (m.status === 'ENDED') return summary(m);
      if (m.status !== 'LIVE') return 'BAD_STATE';
      m.status = 'ENDED';
      m.endedAt = new Date().toISOString();
      return summary(m);
    });
  }

  /** Records where the receptionist scheduled it. */
  setCalendar(id: string, calendar: MeetingCalendar) {
    return this.change(id, (m) => {
      m.calendar = calendar;
      return summary(m);
    });
  }

  /** The live helper took the meeting (one run at a time per meeting). */
  assistBusy(id: string) {
    return this.change(id, (m) => {
      if (m.status !== 'LIVE' || m.assist.busy) return 'BAD_STATE';
      m.assist.busy = true;
      m.assist.error = null;
      return { cursor: m.segments.length };
    });
  }

  /** Applies a helper run: resolves old insights, adds a few new ones, tracks the objective. */
  applyAssist(id: string, out: AssistOutcome) {
    return this.change(id, (m) => {
      const now = new Date().toISOString();
      const known = new Set(m.segments.map((s) => s.id));
      for (const r of out.resolved) {
        const i = m.insights.find((x) => x.id === r.id && !x.resolution);
        if (i) {
          i.resolution = r.resolution;
          i.resolvedAt = now;
        }
      }
      let added = 0;
      for (const n of out.insights) {
        if (added >= MAX_NEW_INSIGHTS || m.insights.length >= MAX_INSIGHTS) break;
        if (m.insights.some((x) => sameTitle(x.title, n.title))) continue;
        const insight: Insight = {
          id: `I${m.insights.length + 1}`,
          kind: n.kind,
          title: n.title,
          body: n.body,
          sourceIds: n.sourceIds.filter((s) => known.has(s)),
          resolution: null,
          createdAt: now,
          resolvedAt: null,
        };
        m.insights.push(insight);
        added++;
      }
      m.assist.cursor = Math.max(m.assist.cursor, out.cursor);
      m.assist.pending = out.pending;
      if (out.pending.length === 0) m.assist.objectiveReachedAt ??= now;
      m.assist.busy = false;
      m.assist.lastRunAt = now;
      m.assist.error = null;
      return { added };
    });
  }

  /** A helper run failed: free the meeting, keep the cursor (the lines are read again). */
  assistFailed(id: string, error: string) {
    return this.change(id, (m) => {
      m.assist.busy = false;
      m.assist.lastRunAt = new Date().toISOString();
      m.assist.error = error;
      return summary(m);
    });
  }

  /** Starts the preparation note; only before or during the call, one at a time. */
  briefingStarted(id: string) {
    return this.change(id, (m) => {
      if (m.status !== 'SCHEDULED' && m.status !== 'LIVE') return 'BAD_STATE';
      if (m.briefing?.status === 'RUNNING') return 'BAD_STATE';
      m.briefing = { status: 'RUNNING', text: null, error: null, at: new Date().toISOString() };
      return summary(m);
    });
  }

  setBriefing(id: string, briefing: Omit<MeetingBriefing, 'at'>) {
    return this.change(id, (m) => {
      m.briefing = { ...briefing, at: new Date().toISOString() };
      return summary(m);
    });
  }

  /** Starts the minutes; only after the meeting ended and with something said, one at a time. */
  minutesStarted(id: string) {
    return this.change(id, (m) => {
      if (m.status !== 'ENDED' || m.segments.length === 0) return 'BAD_STATE';
      if (m.minutes?.status === 'RUNNING') return 'BAD_STATE';
      m.minutes = {
        status: 'RUNNING',
        text: null,
        outcome: null,
        planGoal: null,
        error: null,
        at: new Date().toISOString(),
      };
      return summary(m);
    });
  }

  setMinutes(id: string, minutes: Omit<MeetingMinutes, 'at'>) {
    return this.change(id, (m) => {
      m.minutes = { ...minutes, at: new Date().toISOString() };
      return summary(m);
    });
  }

  cancel(id: string) {
    return this.change(id, (m) => {
      if (m.status !== 'SCHEDULED') return 'BAD_STATE';
      m.status = 'CANCELLED';
      return summary(m);
    });
  }
}
