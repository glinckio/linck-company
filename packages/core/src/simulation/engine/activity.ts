import type { CoreEvent } from '../../events/core-events.ts';
import { ACTIVITY_HISTORY_LIMIT, type SimState } from './sim-state.ts';

/** Employees an event belongs to, for their activity history. */
function subjectsOf(event: CoreEvent): readonly string[] {
  switch (event.type) {
    case 'EmployeeCreated':
    case 'EmployeeStatusChanged':
    case 'EmployeeAssignmentChanged':
    case 'EmployeeDismissed':
      return [event.entityId];
    case 'TaskAssigned':
    case 'TaskStatusChanged':
      return event.payload.assigneeId ? [event.payload.assigneeId] : [];
    case 'MeetingStarted':
      return event.payload.attendeeIds;
    case 'CandidateHired':
      return [event.payload.employeeId];
    case 'InterviewCompleted':
      return [event.payload.interviewerId];
    default:
      return [];
  }
}

/** Appends the event to the bounded history of each employee it concerns. */
export function recordActivity(state: SimState, event: CoreEvent): void {
  for (const id of subjectsOf(event)) {
    if (!state.employees[id]) continue;
    const list = state.activity[id] ?? [];
    list.push({
      id: event.id,
      type: event.type,
      simMinute: event.simMinute,
      entityId: event.entityId,
      payload: event.payload,
    } as SimState['activity'][string][number]);
    if (list.length > ACTIVITY_HISTORY_LIMIT) list.splice(0, list.length - ACTIVITY_HISTORY_LIMIT);
    state.activity[id] = list;
  }
}
