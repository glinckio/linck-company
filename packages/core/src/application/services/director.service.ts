import {
  AGENDA_KINDS,
  type AgendaItem,
  type ExternalAgendaSource,
} from '../../domain/director/director.ts';
import { TASK_PRIORITIES } from '../../domain/work/work.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import type { EngineContext } from '../../simulation/engine/engine-context.ts';
import type { Command, CommandError } from '../commands/commands.ts';
import {
  cancelMeeting,
  commitMeeting,
  directorConflict,
  validateMeeting,
} from './meeting.service.ts';

type Handled = Result<void, CommandError>;
const validTitle = (s: string) => s.trim().length > 0 && s.trim().length <= 120;
const validLink = (s: string) => s.length <= 500 && /^https?:\/\/\S+$/.test(s);
/** External calendars may hold long or untitled events; keep them, but bounded. */
const MAX_EXTERNAL_ITEMS = 500;
const EXTERNAL_SOURCES: readonly ExternalAgendaSource[] = ['GOOGLE', 'MICROSOFT'];
const EXTERNAL_MAX_DURATION = 14 * 24 * 60;

export function addAgendaItem(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'AddAgendaItem' }>,
): Handled {
  const { state, layout } = ctx;
  if (!validTitle(cmd.title)) return err({ code: 'INVALID_NAME', field: 'title' });
  if (!AGENDA_KINDS.includes(cmd.kind)) return err({ code: 'INVALID_FIELD', field: 'kind' });
  if (!Number.isInteger(cmd.startMinute) || cmd.startMinute < state.clock.minute) {
    return err({ code: 'IN_THE_PAST', startMinute: cmd.startMinute });
  }
  const minDuration = cmd.kind === 'REMINDER' ? 0 : 5;
  if (
    !Number.isInteger(cmd.durationMinutes) ||
    cmd.durationMinutes < minDuration ||
    cmd.durationMinutes > 720
  ) {
    return err({ code: 'INVALID_FIELD', field: 'durationMinutes' });
  }
  const roomId = cmd.roomId ?? null;
  if (roomId !== null && !layout.rooms.has(roomId)) return err({ code: 'UNKNOWN_ROOM', roomId });
  const participants = cmd.participantIds ?? [];
  const location = cmd.location?.trim() || null;
  if (location && location.length > 80) return err({ code: 'INVALID_FIELD', field: 'location' });
  const link = cmd.link?.trim() || null;
  if (link && !validLink(link)) return err({ code: 'INVALID_FIELD', field: 'link' });

  const spec =
    participants.length > 0
      ? {
          title: cmd.title,
          kind: cmd.kind === 'CLIENT' ? ('CLIENT' as const) : ('MANAGEMENT' as const),
          roomId: roomId ?? '',
          startMinute: cmd.startMinute,
          durationMinutes: cmd.durationMinutes,
          participantIds: participants,
          withDirector: true,
          projectId: null,
        }
      : null;
  if (spec) {
    if (roomId === null) return err({ code: 'INVALID_FIELD', field: 'roomId' });
    const check = validateMeeting(ctx, spec);
    if (!check.ok) return check;
  } else if (cmd.kind !== 'REMINDER') {
    const conflict = directorConflict(ctx, cmd);
    if (conflict) return err({ code: 'DIRECTOR_CONFLICT', title: conflict });
  }

  // --- validated: mutate
  const meetingId = spec ? commitMeeting(ctx, spec) : null;
  const id = ctx.nextId('agenda');
  const item: AgendaItem = {
    id,
    title: cmd.title.trim(),
    kind: cmd.kind,
    startMinute: cmd.startMinute,
    durationMinutes: cmd.durationMinutes,
    roomId,
    location,
    meetingId,
    notes: cmd.notes?.trim() ?? '',
    link,
    source: 'MANUAL',
    externalId: null,
    status: 'PLANNED',
    createdAtMinute: state.clock.minute,
    remindedAtMinute: null,
  };
  state.agenda[id] = item;
  ctx.emit('AgendaItemAdded', id, {
    title: item.title,
    kind: item.kind,
    startMinute: item.startMinute,
    meetingId,
  });
  return ok(undefined);
}

export function cancelAgendaItem(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'CancelAgendaItem' }>,
): Handled {
  const item = ctx.state.agenda[cmd.agendaItemId];
  if (!item) return err({ code: 'UNKNOWN_AGENDA_ITEM', agendaItemId: cmd.agendaItemId });
  if (item.status !== 'PLANNED') return err({ code: 'NO_CHANGE' });
  const meeting = item.meetingId ? ctx.state.meetings[item.meetingId] : undefined;
  if (meeting && (meeting.status === 'SCHEDULED' || meeting.status === 'GATHERING')) {
    const r = cancelMeeting(ctx, meeting.id);
    if (!r.ok) return r;
  }
  item.status = 'CANCELLED';
  ctx.emit('AgendaItemCancelled', item.id, { title: item.title });
  return ok(undefined);
}

export function addDirectorTask(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'AddDirectorTask' }>,
): Handled {
  if (!validTitle(cmd.title)) return err({ code: 'INVALID_NAME', field: 'title' });
  if (!TASK_PRIORITIES.includes(cmd.priority))
    return err({ code: 'INVALID_FIELD', field: 'priority' });
  if (cmd.dueMinute !== null && !Number.isInteger(cmd.dueMinute)) {
    return err({ code: 'INVALID_FIELD', field: 'dueMinute' });
  }
  const id = ctx.nextId('dtask');
  ctx.state.directorTasks[id] = {
    id,
    title: cmd.title.trim(),
    priority: cmd.priority,
    dueMinute: cmd.dueMinute,
    status: 'TODO',
    createdAtMinute: ctx.state.clock.minute,
    completedAtMinute: null,
  };
  ctx.emit('DirectorTaskAdded', id, {
    title: cmd.title.trim(),
    priority: cmd.priority,
    dueMinute: cmd.dueMinute,
  });
  return ok(undefined);
}

export function closeDirectorTask(
  ctx: EngineContext,
  id: string,
  outcome: 'DONE' | 'CANCELLED',
): Handled {
  const task = ctx.state.directorTasks[id];
  if (!task) return err({ code: 'UNKNOWN_DIRECTOR_TASK', directorTaskId: id });
  if (task.status !== 'TODO') return err({ code: 'NO_CHANGE' });
  task.status = outcome;
  task.completedAtMinute = ctx.state.clock.minute;
  if (outcome === 'DONE') ctx.emit('DirectorTaskCompleted', id, { title: task.title });
  else ctx.emit('DirectorTaskCancelled', id, { title: task.title });
  return ok(undefined);
}

export function syncExternalAgenda(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'SyncExternalAgenda' }>,
): Handled {
  const { state } = ctx;
  if (!EXTERNAL_SOURCES.includes(cmd.source)) {
    return err({ code: 'INVALID_FIELD', field: 'source' });
  }
  if (
    !Number.isInteger(cmd.fromMinute) ||
    !Number.isInteger(cmd.toMinute) ||
    cmd.toMinute <= cmd.fromMinute
  ) {
    return err({ code: 'INVALID_FIELD', field: 'range' });
  }
  if (cmd.items.length > MAX_EXTERNAL_ITEMS) return err({ code: 'INVALID_FIELD', field: 'items' });
  const seen = new Set<string>();
  for (const e of cmd.items) {
    if (typeof e.externalId !== 'string' || e.externalId.length === 0 || seen.has(e.externalId)) {
      return err({ code: 'INVALID_FIELD', field: 'externalId' });
    }
    seen.add(e.externalId);
    if (!Number.isInteger(e.startMinute))
      return err({ code: 'INVALID_FIELD', field: 'startMinute' });
    if (
      !Number.isInteger(e.durationMinutes) ||
      e.durationMinutes < 0 ||
      e.durationMinutes > EXTERNAL_MAX_DURATION
    ) {
      return err({ code: 'INVALID_FIELD', field: 'durationMinutes' });
    }
    if (e.link !== null && !validLink(e.link)) return err({ code: 'INVALID_FIELD', field: 'link' });
  }

  // --- validated: mutate
  const existing = new Map<string, AgendaItem>();
  for (const item of Object.values(state.agenda)) {
    if (item.source === cmd.source && item.externalId) existing.set(item.externalId, item);
  }
  let added = 0;
  let updated = 0;
  let removed = 0;
  for (const e of cmd.items) {
    const title = e.title.trim().slice(0, 120) || '(sem título)';
    const location = e.location?.trim().slice(0, 80) || null;
    const notes = e.notes.trim().slice(0, 2000);
    const prev = existing.get(e.externalId);
    if (prev) {
      const changed =
        prev.title !== title ||
        prev.startMinute !== e.startMinute ||
        prev.durationMinutes !== e.durationMinutes ||
        prev.location !== location ||
        prev.link !== e.link ||
        prev.notes !== notes ||
        prev.status !== 'PLANNED';
      if (changed) {
        if (prev.startMinute !== e.startMinute) prev.remindedAtMinute = null;
        Object.assign(prev, {
          title,
          startMinute: e.startMinute,
          durationMinutes: e.durationMinutes,
          location,
          link: e.link,
          notes,
          status: 'PLANNED',
        });
        updated++;
      }
      continue;
    }
    const id = ctx.nextId('agenda');
    state.agenda[id] = {
      id,
      title,
      kind: 'EVENT',
      startMinute: e.startMinute,
      durationMinutes: e.durationMinutes,
      roomId: null,
      location,
      meetingId: null,
      notes,
      link: e.link,
      source: cmd.source,
      externalId: e.externalId,
      status: 'PLANNED',
      createdAtMinute: state.clock.minute,
      // Past events need no reminder.
      remindedAtMinute: e.startMinute <= state.clock.minute ? state.clock.minute : null,
    };
    added++;
  }
  for (const [externalId, item] of existing) {
    if (seen.has(externalId)) continue;
    if (item.startMinute < cmd.fromMinute || item.startMinute >= cmd.toMinute) continue;
    delete state.agenda[item.id];
    removed++;
  }
  ctx.emit('ExternalAgendaSynced', cmd.source, { source: cmd.source, added, updated, removed });
  return ok(undefined);
}

export function removeAgendaSource(ctx: EngineContext, source: ExternalAgendaSource): Handled {
  if (!EXTERNAL_SOURCES.includes(source)) {
    return err({ code: 'INVALID_FIELD', field: 'source' });
  }
  const items = Object.values(ctx.state.agenda).filter((a) => a.source === source);
  for (const item of items) delete ctx.state.agenda[item.id];
  ctx.emit('AgendaSourceRemoved', source, { source, removed: items.length });
  return ok(undefined);
}
