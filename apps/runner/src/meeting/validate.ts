import { FLOORS, type Floor } from '../types.ts';
import {
  MAX_BATCH,
  MAX_SEGMENT_TEXT,
  MEETING_KINDS,
  type MeetingCalendar,
  type MeetingKind,
  type MeetingRequest,
  SPEAKERS,
  type Speaker,
} from './types.ts';

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (field: string): Result<never> => ({ ok: false, error: `campo inválido: ${field}` });

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;

function text(v: unknown, min: number, max: number, singleLine = true): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (t.length < min || t.length > max) return null;
  if (singleLine && /[\r\n]/.test(t)) return null;
  return t;
}

const optional = (v: unknown, max: number) =>
  v === undefined || v === null || (typeof v === 'string' && v.trim() === '')
    ? { ok: true as const, value: null }
    : text(v, 1, max) === null
      ? { ok: false as const }
      : { ok: true as const, value: text(v, 1, max) };

export function validateMeeting(body: unknown): Result<MeetingRequest> {
  if (typeof body !== 'object' || body === null) return fail('corpo');
  const b = body as Record<string, unknown>;
  if (!FLOORS.includes(b.floorId as Floor)) return fail('floorId');
  if (!MEETING_KINDS.includes(b.kind as MeetingKind)) return fail('kind');
  const kind = b.kind as MeetingKind;
  const title = text(b.title, 1, 120);
  if (title === null) return fail('title');
  const objective = text(b.objective, 1, 1000, false);
  if (objective === null) return fail('objective');
  const context = b.context === undefined ? '' : text(b.context, 0, 20_000, false);
  if (context === null) return fail('context');
  const agendaRaw = b.agenda ?? [];
  if (!Array.isArray(agendaRaw) || agendaRaw.length > 20) return fail('agenda');
  const agenda: string[] = [];
  for (const item of agendaRaw) {
    const t = text(item, 1, 200);
    if (t === null) return fail('agenda');
    agenda.push(t);
  }
  const projectId = optional(b.projectId, 80);
  const projectName = optional(b.projectName, 120);
  const clientName = optional(b.clientName, 80);
  if (!projectId.ok) return fail('projectId');
  if (!projectName.ok) return fail('projectName');
  if (!clientName.ok) return fail('clientName');
  let repository: string | null = null;
  if (b.repository !== undefined && b.repository !== null && b.repository !== '') {
    if (typeof b.repository !== 'string' || !REPO.test(b.repository)) return fail('repository');
    repository = b.repository;
  }
  if (
    typeof b.scheduledAt !== 'string' ||
    !ISO.test(b.scheduledAt) ||
    Number.isNaN(Date.parse(b.scheduledAt))
  ) {
    return fail('scheduledAt');
  }
  const duration = b.durationMinutes ?? 60;
  if (!Number.isInteger(duration) || (duration as number) < 10 || (duration as number) > 480) {
    return fail('durationMinutes');
  }
  if (kind === 'PROJECT' && (!projectId.value || !projectName.value)) return fail('projectId');
  if (kind !== 'PROJECT' && !clientName.value) return fail('clientName');
  return {
    ok: true,
    value: {
      floorId: b.floorId as Floor,
      kind,
      title,
      projectId: kind === 'PROJECT' ? projectId.value : null,
      projectName: kind === 'PROJECT' ? projectName.value : null,
      repository: kind === 'PROJECT' ? repository : null,
      clientName: clientName.value,
      objective,
      context,
      agenda,
      scheduledAt: b.scheduledAt,
      durationMinutes: duration as number,
    },
  };
}

/** What the receptionist did with the meeting in the calendar. */
export function validateCalendar(body: unknown): Result<MeetingCalendar> {
  const b = (body ?? {}) as Record<string, unknown>;
  if (b.source !== 'GOOGLE' && b.source !== 'LOCAL') return fail('source');
  const eventId = optional(b.eventId, 200);
  if (!eventId.ok) return fail('eventId');
  let link: string | null = null;
  if (b.link !== undefined && b.link !== null && b.link !== '') {
    if (typeof b.link !== 'string' || b.link.length > 500 || !/^https:\/\/\S+$/.test(b.link)) {
      return fail('link');
    }
    link = b.link;
  }
  return { ok: true, value: { source: b.source, eventId: eventId.value, link } };
}

/** What the agenda helper needs: what the meeting is for. */
export interface AgendaInput {
  kind: MeetingKind;
  objective: string;
  context: string;
  projectName: string | null;
  repository: string | null;
  clientName: string | null;
}

export function validateAgendaInput(body: unknown): Result<AgendaInput> {
  const b = (body ?? {}) as Record<string, unknown>;
  if (!MEETING_KINDS.includes(b.kind as MeetingKind)) return fail('kind');
  const objective = text(b.objective, 1, 1000, false);
  if (objective === null) return fail('objective');
  const context = b.context === undefined ? '' : text(b.context, 0, 20_000, false);
  if (context === null) return fail('context');
  const projectName = optional(b.projectName, 120);
  const clientName = optional(b.clientName, 80);
  if (!projectName.ok) return fail('projectName');
  if (!clientName.ok) return fail('clientName');
  let repository: string | null = null;
  if (b.repository !== undefined && b.repository !== null && b.repository !== '') {
    if (typeof b.repository !== 'string' || !REPO.test(b.repository)) return fail('repository');
    repository = b.repository;
  }
  return {
    ok: true,
    value: {
      kind: b.kind as MeetingKind,
      objective,
      context,
      projectName: projectName.value,
      repository,
      clientName: clientName.value,
    },
  };
}

export interface SegmentInput {
  speaker: Speaker;
  label: string | null;
  text: string;
  atMs: number;
}

/** A batch of finished transcript lines from the browser. Empty lines are dropped. */
export function validateSegments(body: unknown): Result<SegmentInput[]> {
  const list = (body as { segments?: unknown } | null)?.segments;
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_BATCH) return fail('segments');
  const out: SegmentInput[] = [];
  for (const s of list as Array<Record<string, unknown>>) {
    if (typeof s !== 'object' || s === null) return fail('segments');
    if (!SPEAKERS.includes(s.speaker as Speaker)) return fail('speaker');
    if (typeof s.text !== 'string' || s.text.length > MAX_SEGMENT_TEXT) return fail('text');
    if (!Number.isInteger(s.atMs) || (s.atMs as number) < 0 || (s.atMs as number) > 24 * 3600_000) {
      return fail('atMs');
    }
    const label = optional(s.label, 40);
    if (!label.ok) return fail('label');
    const t = s.text.replace(/\s+/g, ' ').trim();
    if (t)
      out.push({
        speaker: s.speaker as Speaker,
        label: label.value,
        text: t,
        atMs: s.atMs as number,
      });
  }
  return { ok: true, value: out };
}
