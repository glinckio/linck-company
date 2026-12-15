import { AGENDA_KINDS, type AgendaItem } from '../../domain/director/director.ts';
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
