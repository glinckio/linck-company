import { agendaOverlap } from '../../domain/director/director.ts';
import type { Employee } from '../../domain/employees/employee.ts';
import {
  isActiveMeeting,
  MEETING_ROOM_KINDS,
  type Meeting,
  type MeetingKind,
  meetingsOverlap,
} from '../../domain/meetings/meeting.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import type { EngineContext } from '../../simulation/engine/engine-context.ts';
import type { CommandError } from '../commands/commands.ts';
import { sendAway } from './presence.service.ts';
import { returnToRoutine } from './routine.service.ts';

export interface MeetingSpec {
  title: string;
  kind: MeetingKind;
  roomId: string;
  startMinute: number;
  durationMinutes: number;
  participantIds: string[];
  withDirector: boolean;
  projectId: string | null;
  candidateId?: string | null;
  recurringId?: string | null;
}

export interface ValidateOptions {
  /** Seats needed for people not yet in the state (interview candidate). */
  extraSeats?: number;
  /** Agenda item to ignore in the director conflict check. */
  ignoreAgendaItemId?: string;
}

/** Seats the given people could use in a room (excludes other people's desks). */
export function meetingSeats(
  ctx: EngineContext,
  roomId: string,
  participantIds: readonly string[],
): number {
  const { layout, state } = ctx;
  let seats = 0;
  for (const p of layout.slots.values()) {
    if (p.roomId !== roomId || p.slotKind !== 'SIT') continue;
    const ws = layout.workstationBySeat.get(p.slotId);
    if (ws) {
      if (ws.reserved) continue;
      const owner = Object.values(state.employees).find((e) => e.workstationId === ws.id);
      if (owner && !participantIds.includes(owner.id)) continue;
    }
    seats++;
  }
  return seats;
}

export function validateMeeting(
  ctx: EngineContext,
  spec: MeetingSpec,
  options: ValidateOptions = {},
): Result<void, CommandError> {
  const { state, layout } = ctx;
  const title = spec.title.trim();
  if (title.length === 0 || title.length > 120)
    return err({ code: 'INVALID_NAME', field: 'title' });
  const room = layout.rooms.get(spec.roomId);
  if (!room) return err({ code: 'UNKNOWN_ROOM', roomId: spec.roomId });
  if (!(MEETING_ROOM_KINDS as readonly string[]).includes(room.kind)) {
    return err({ code: 'ROOM_NOT_BOOKABLE', roomId: spec.roomId });
  }
  if (!Number.isInteger(spec.startMinute) || spec.startMinute < state.clock.minute) {
    return err({ code: 'IN_THE_PAST', startMinute: spec.startMinute });
  }
  if (
    !Number.isInteger(spec.durationMinutes) ||
    spec.durationMinutes < 5 ||
    spec.durationMinutes > 480
  ) {
    return err({ code: 'INVALID_FIELD', field: 'durationMinutes' });
  }
  const ids = spec.participantIds;
  if (new Set(ids).size !== ids.length)
    return err({ code: 'INVALID_FIELD', field: 'participantIds' });
  if (ids.length + (options.extraSeats ?? 0) === 0) {
    return err({ code: 'INVALID_FIELD', field: 'participantIds' });
  }
  for (const id of ids) {
    const e = state.employees[id];
    if (!e) return err({ code: 'UNKNOWN_EMPLOYEE', employeeId: id });
    if (e.departing) return err({ code: 'NOT_STAFF', employeeId: id });
  }
  if (spec.projectId && !state.projects[spec.projectId]) {
    return err({ code: 'UNKNOWN_PROJECT', projectId: spec.projectId });
  }
  const capacity = Math.min(room.capacity, meetingSeats(ctx, room.id, ids));
  if (ids.length + (options.extraSeats ?? 0) > capacity) {
    return err({ code: 'ROOM_CAPACITY', roomId: room.id, capacity });
  }
  for (const m of Object.values(state.meetings)) {
    if (!isActiveMeeting(m) || !meetingsOverlap(m, spec)) continue;
    if (m.roomId === spec.roomId)
      return err({ code: 'ROOM_CONFLICT', roomId: m.roomId, meetingId: m.id });
    const shared = ids.find((id) => m.participantIds.includes(id));
    if (shared) return err({ code: 'PARTICIPANT_CONFLICT', employeeId: shared, meetingId: m.id });
  }
  if (spec.withDirector) {
    const conflict = directorConflict(ctx, spec, options.ignoreAgendaItemId);
    if (conflict) return err({ code: 'DIRECTOR_CONFLICT', title: conflict });
  }
  return ok(undefined);
}

/** Title of something already in the director's day that overlaps, if any. */
export function directorConflict(
  ctx: EngineContext,
  slot: { startMinute: number; durationMinutes: number },
  ignoreAgendaItemId?: string,
): string | null {
  for (const item of Object.values(ctx.state.agenda)) {
    if (item.status !== 'PLANNED' || item.id === ignoreAgendaItemId) continue;
    if (item.kind === 'REMINDER') continue;
    // Real calendars overlap all the time; only the director's own items block a slot.
    if (item.source !== 'MANUAL') continue;
    if (agendaOverlap(item, slot)) return item.title;
  }
  for (const m of Object.values(ctx.state.meetings)) {
    if (!m.withDirector || !isActiveMeeting(m)) continue;
    if (agendaOverlap(m, slot)) return m.title;
  }
  return null;
}

/** Creates the meeting. Call `validateMeeting` first. Returns the new id. */
export function commitMeeting(ctx: EngineContext, spec: MeetingSpec): string {
  const id = ctx.nextId('meet');
  const meeting: Meeting = {
    id,
    title: spec.title.trim(),
    kind: spec.kind,
    roomId: spec.roomId,
    startMinute: spec.startMinute,
    durationMinutes: spec.durationMinutes,
    participantIds: [...spec.participantIds],
    withDirector: spec.withDirector,
    projectId: spec.projectId,
    status: 'SCHEDULED',
    createdAtMinute: ctx.state.clock.minute,
    callerId: null,
    calledAtMinute: null,
    startedAtMinute: null,
    endedAtMinute: null,
    attendeeIds: [],
    candidateId: spec.candidateId ?? null,
    recurringId: spec.recurringId ?? null,
  };
  ctx.state.meetings[id] = meeting;
  ctx.emit('MeetingScheduled', id, {
    title: meeting.title,
    kind: meeting.kind,
    roomId: meeting.roomId,
    startMinute: meeting.startMinute,
    durationMinutes: meeting.durationMinutes,
    participantIds: [...meeting.participantIds],
    withDirector: meeting.withDirector,
  });
  return id;
}

export function bookMeeting(
  ctx: EngineContext,
  spec: MeetingSpec,
  options: ValidateOptions = {},
): Result<string, CommandError> {
  const check = validateMeeting(ctx, spec, options);
  if (!check.ok) return check;
  return ok(commitMeeting(ctx, spec));
}

/** Releases everyone engaged in the meeting (cancelled before it ended). */
function releaseParticipants(ctx: EngineContext, meeting: Meeting): void {
  const people = new Set([
    ...meeting.participantIds,
    ...(meeting.callerId ? [meeting.callerId] : []),
  ]);
  for (const id of people) {
    const e = ctx.state.employees[id];
    if (!e || e.meetingId !== meeting.id) continue;
    e.meetingId = null;
    if (e.employment === 'STAFF') returnToRoutine(ctx, e);
  }
}

export function cancelMeeting(ctx: EngineContext, meetingId: string): Result<void, CommandError> {
  const meeting = ctx.state.meetings[meetingId];
  if (!meeting) return err({ code: 'UNKNOWN_MEETING', meetingId });
  if (meeting.status !== 'SCHEDULED' && meeting.status !== 'GATHERING') {
    return err({ code: 'MEETING_NOT_CANCELLABLE', meetingId });
  }
  meeting.status = 'CANCELLED';
  releaseParticipants(ctx, meeting);
  const candidate = meeting.candidateId ? ctx.state.candidates[meeting.candidateId] : undefined;
  if (candidate && candidate.status === 'INTERVIEW_SCHEDULED') {
    candidate.status = 'APPLIED';
    candidate.interviewMeetingId = null;
    candidate.interviewerId = null;
    const visitor = candidate.employeeId ? ctx.state.employees[candidate.employeeId] : undefined;
    if (visitor) sendAway(ctx, visitor, 'entrevista cancelada');
  }
  for (const item of Object.values(ctx.state.agenda)) {
    if (item.meetingId === meetingId && item.status === 'PLANNED') item.status = 'CANCELLED';
  }
  ctx.emit('MeetingCancelled', meetingId, {
    title: meeting.title,
    participantIds: [...meeting.participantIds],
  });
  return ok(undefined);
}

/** Removes someone leaving the company from upcoming meetings. */
export function withdrawFromMeetings(ctx: EngineContext, e: Employee): void {
  for (const m of Object.values(ctx.state.meetings)) {
    if (!isActiveMeeting(m) || !m.participantIds.includes(e.id)) continue;
    m.participantIds = m.participantIds.filter((id) => id !== e.id);
  }
  e.meetingId = null;
}
