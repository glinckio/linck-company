import { changeEmployeeStatus } from '../../application/commands/employee-status.service.ts';
import {
  INTERVIEW_HOST_SLOT,
  onInterviewEnded,
} from '../../application/services/hiring.service.ts';
import { bookMeeting } from '../../application/services/meeting.service.ts';
import { returnToRoutine } from '../../application/services/routine.service.ts';
import type { Employee, EmployeeStatus } from '../../domain/employees/employee.ts';
import { canTransition } from '../../domain/employees/employee-status.ts';
import {
  ASSISTANT_CALL_LEAD,
  GATHER_WINDOW,
  isActiveMeeting,
  type Meeting,
} from '../../domain/meetings/meeting.ts';
import { boundsCenter } from '../../domain/world/layout.ts';
import { absoluteMinute, simCalendar } from '../clock/sim-time.ts';
import type { Behavior, EngineContext } from '../engine/engine-context.ts';
import { planPath, startMovement } from '../movement/movement.ts';
import { pathLength, WALK_SPEED_M_PER_MIN } from '../movement/navigation.ts';

/** Instantiates today's recurring meetings (dailies) once per day. */
export function recurringMeetingsBehavior(): Behavior {
  return {
    name: 'recurring-meetings',
    tick(ctx) {
      const { state } = ctx;
      const cal = simCalendar(state.startDate, state.clock.minute);
      if (state.recurringDay === cal.day) return;
      state.recurringDay = cal.day;
      const templates = Object.values(state.recurringMeetings).sort((a, b) =>
        a.id < b.id ? -1 : 1,
      );
      for (const r of templates) {
        if (!r.weekdays.includes(cal.weekday)) continue;
        const startMinute = absoluteMinute(state.startDate, cal.day, r.minuteOfDay);
        if (startMinute - GATHER_WINDOW < state.clock.minute) continue;
        const participantIds = r.participantIds.filter((id) => {
          const e = state.employees[id];
          return e && e.employment === 'STAFF' && !e.departing;
        });
        // People already busy (e.g. an interview) skip today's instance; a booked room or
        // the director being busy skips the whole meeting.
        while (participantIds.length > 0) {
          const booked = bookMeeting(ctx, {
            title: r.title,
            kind: r.kind,
            roomId: r.roomId,
            startMinute,
            durationMinutes: r.durationMinutes,
            participantIds,
            withDirector: r.withDirector,
            projectId: null,
            recurringId: r.id,
          });
          if (booked.ok || booked.error.code !== 'PARTICIPANT_CONFLICT') break;
          const busy = booked.error.employeeId;
          participantIds.splice(participantIds.indexOf(busy), 1);
        }
      }
    },
  };
}

/** Drives every booked meeting: call people, start, end, send them back. */
export function meetingBehavior(): Behavior {
  return {
    name: 'meetings',
    tick(ctx) {
      const now = ctx.state.clock.minute;
      const active = Object.values(ctx.state.meetings)
        .filter(isActiveMeeting)
        .sort((a, b) => a.startMinute - b.startMinute || (a.id < b.id ? -1 : 1));
      for (const m of active) {
        if (
          (m.status === 'SCHEDULED' || m.status === 'GATHERING') &&
          m.withDirector &&
          !m.callerId &&
          now >= m.startMinute - ASSISTANT_CALL_LEAD &&
          now <= m.startMinute - 15
        ) {
          startAssistantCall(ctx, m);
        }
        if (m.status === 'SCHEDULED' && now >= m.startMinute - GATHER_WINDOW) {
          openGathering(ctx, m);
        }
        if (m.status === 'GATHERING') {
          dispatchParticipants(ctx, m);
          if (now >= m.startMinute) start(ctx, m);
        }
        if (m.status === 'IN_PROGRESS' && now >= m.startMinute + m.durationMinutes) end(ctx, m);
      }
    },
  };
}

function arrivalFor(ctx: EngineContext, m: Meeting): EmployeeStatus {
  return ctx.layout.rooms.get(m.roomId)?.kind === 'INTERVIEW' ? 'IN_INTERVIEW' : 'IN_MEETING';
}

/** Hub of a room: its non-door waypoint closest to the room center. */
function roomHub(ctx: EngineContext, roomId: string): string | null {
  const room = ctx.layout.rooms.get(roomId);
  if (!room) return null;
  const c = boundsCenter(room.bounds);
  let best: { id: string; d: number } | null = null;
  for (const w of ctx.layout.waypoints.values()) {
    if (w.roomId !== roomId || w.id.startsWith('wp.door.')) continue;
    const d = Math.hypot(w.position.x - c.x, w.position.z - c.z);
    if (!best || d < best.d - 1e-9 || (Math.abs(d - best.d) <= 1e-9 && w.id < best.id)) {
      best = { id: w.id, d };
    }
  }
  return best?.id ?? null;
}

function findAssistant(ctx: EngineContext): Employee | null {
  const list = Object.values(ctx.state.employees)
    .filter(
      (e) =>
        e.role === 'EXECUTIVE_ASSISTANT' &&
        e.employment === 'STAFF' &&
        !e.departing &&
        e.location.roomId !== null &&
        e.status !== 'OFFLINE' &&
        e.meetingId === null,
    )
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  return list[0] ?? null;
}

/** Director meetings: the assistant walks to where most participants are to call them. */
function startAssistantCall(ctx: EngineContext, m: Meeting): void {
  const assistant = findAssistant(ctx);
  if (!assistant) return;
  const rooms = new Map<string, number>();
  for (const id of m.participantIds) {
    const e = ctx.state.employees[id];
    const room = e?.movement ? null : e?.location.roomId;
    if (!e || e.id === assistant.id || !room || room === m.roomId) continue;
    rooms.set(room, (rooms.get(room) ?? 0) + 1);
  }
  const target = [...rooms.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
  if (!target || target[0] === assistant.location.roomId) return;
  const hub = roomHub(ctx, target[0]);
  if (!hub) return;
  const r = startMovement(
    ctx,
    assistant.id,
    { kind: 'WAYPOINT', waypointId: hub },
    `chamar participantes: ${m.title}`,
    { arrivalStatus: 'AVAILABLE' },
  );
  if (!r.ok) return;
  assistant.meetingId = m.id;
  m.callerId = assistant.id;
  ctx.emit('MeetingCallStarted', m.id, {
    title: m.title,
    callerId: assistant.id,
    toRoomId: target[0],
  });
}

function openGathering(ctx: EngineContext, m: Meeting): void {
  m.status = 'GATHERING';
  m.calledAtMinute = ctx.state.clock.minute;
  const absent = m.participantIds.filter((id) => {
    const e = ctx.state.employees[id];
    return !e || e.departing || (e.employment === 'STAFF' && e.status === 'OFFLINE');
  });
  ctx.emit('MeetingGathering', m.id, {
    title: m.title,
    roomId: m.roomId,
    participantIds: m.participantIds.filter((id) => !absent.includes(id)),
    absentIds: absent,
  });
}

/** Minutes the employee needs to walk to the meeting room (rough, via the room hub). */
function travelMinutes(ctx: EngineContext, e: Employee, roomId: string): number {
  if (e.location.roomId === roomId && !e.movement) return 0;
  const hub = roomHub(ctx, roomId);
  if (!hub) return 0;
  const path = planPath(ctx.layout, e, { accessWaypointId: hub, approach: [] });
  return path ? Math.ceil((pathLength(path) / WALK_SPEED_M_PER_MIN) * 1.15) + 5 : 0;
}

/** Sends each participant in time to arrive by the start (everyone at once once called). */
function dispatchParticipants(ctx: EngineContext, m: Meeting): void {
  const now = ctx.state.clock.minute;
  const caller = m.callerId ? ctx.state.employees[m.callerId] : undefined;
  const calledInPerson = caller !== undefined && caller.meetingId === m.id && !caller.movement;
  const arrival = arrivalFor(ctx, m);
  // Interviewer takes the host chair before the candidate picks a seat.
  const ordered = [...m.participantIds].sort((a, b) => {
    const ca = ctx.state.employees[a]?.employment === 'CANDIDATE' ? 1 : 0;
    const cb = ctx.state.employees[b]?.employment === 'CANDIDATE' ? 1 : 0;
    return ca - cb;
  });
  for (const id of ordered) {
    const e = ctx.state.employees[id];
    if (!e || e.departing) continue;
    const isCaller = caller !== undefined && caller.id === e.id;
    if (e.meetingId === m.id && !(isCaller && calledInPerson && e.location.roomId !== m.roomId)) {
      continue;
    }
    const visitor = e.employment === 'CANDIDATE';
    if (!visitor && e.status === 'OFFLINE') continue;
    if (e.meetingId !== null && e.meetingId !== m.id) continue;
    if (!calledInPerson && now < m.startMinute - travelMinutes(ctx, e, m.roomId) - 1) continue;
    const reason = visitor ? m.title : `reunião: ${m.title}`;
    const host =
      m.candidateId !== null &&
      !visitor &&
      ctx.layout.slots.get(INTERVIEW_HOST_SLOT)?.roomId === m.roomId;
    let r = host
      ? startMovement(ctx, e.id, { kind: 'SLOT', slotId: INTERVIEW_HOST_SLOT }, reason, {
          arrivalStatus: arrival,
        })
      : startMovement(ctx, e.id, { kind: 'ROOM', roomId: m.roomId }, reason, {
          arrivalStatus: arrival,
        });
    if (host && !r.ok && r.error.code !== 'NO_CHANGE') {
      r = startMovement(ctx, e.id, { kind: 'ROOM', roomId: m.roomId }, reason, {
        arrivalStatus: arrival,
      });
    }
    if (!r.ok && r.error.code === 'NO_CHANGE') {
      if (e.status !== arrival && canTransition(e.status, arrival)) {
        changeEmployeeStatus(ctx, e.id, arrival, reason);
      }
    } else if (!r.ok) {
      continue; // no seat / cannot leave now: retried next minute until the start
    }
    e.meetingId = m.id;
    e.currentTaskId = null;
  }
  // The caller goes back once people were called, unless they attend.
  if (calledInPerson && caller && !m.participantIds.includes(caller.id)) {
    caller.meetingId = null;
    returnToRoutine(ctx, caller);
  }
}

function start(ctx: EngineContext, m: Meeting): void {
  m.status = 'IN_PROGRESS';
  m.startedAtMinute = ctx.state.clock.minute;
  m.attendeeIds = m.participantIds.filter((id) => {
    const e = ctx.state.employees[id];
    return e && e.meetingId === m.id && !e.movement && e.location.roomId === m.roomId;
  });
  ctx.emit('MeetingStarted', m.id, {
    title: m.title,
    roomId: m.roomId,
    participantIds: [...m.participantIds],
    attendeeIds: [...m.attendeeIds],
  });
}

function end(ctx: EngineContext, m: Meeting): void {
  m.status = 'DONE';
  m.endedAtMinute = ctx.state.clock.minute;
  for (const item of Object.values(ctx.state.agenda)) {
    if (item.meetingId === m.id && item.status === 'PLANNED') item.status = 'DONE';
  }
  ctx.emit('MeetingEnded', m.id, {
    title: m.title,
    roomId: m.roomId,
    participantIds: [...m.participantIds],
  });
  if (m.candidateId) onInterviewEnded(ctx, m);
  for (const id of m.participantIds) {
    const e = ctx.state.employees[id];
    if (!e || e.meetingId !== m.id) continue;
    e.meetingId = null;
    if (e.employment === 'STAFF' && !e.departing) returnToRoutine(ctx, e);
  }
}
