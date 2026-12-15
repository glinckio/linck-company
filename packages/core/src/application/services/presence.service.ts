import type { Employee } from '../../domain/employees/employee.ts';
import type { EngineContext } from '../../simulation/engine/engine-context.ts';
import { releaseSlotsOf } from '../../simulation/engine/occupancy.ts';
import { startMovement } from '../../simulation/movement/movement.ts';

/** Walks someone out of the building for good; `presenceBehavior` removes them outside. */
export function sendAway(ctx: EngineContext, e: Employee, reason: string): void {
  e.departing = true;
  e.meetingId = null;
  e.currentTaskId = null;
  if (e.location.roomId === null && !e.movement) return;
  const r = startMovement(ctx, e.id, { kind: 'EXIT' }, reason, { arrivalStatus: 'OFFLINE' });
  if (!r.ok && r.error.code !== 'NO_CHANGE') {
    // Cannot walk (should not happen with a connected layout): leave immediately.
    releaseSlotsOf(ctx.state, e.id);
    e.movement = null;
    e.location = { roomId: null, waypointId: ctx.layout.layout.entranceWaypointId, slotId: null };
  }
}

/** Deletes a departed person from the state (no dangling seat or history). */
export function removeEmployee(ctx: EngineContext, e: Employee): void {
  releaseSlotsOf(ctx.state, e.id);
  delete ctx.state.employees[e.id];
  delete ctx.state.activity[e.id];
  for (const c of Object.values(ctx.state.candidates)) {
    if (c.employeeId === e.id && c.status !== 'HIRED') c.employeeId = null;
  }
  ctx.emit('EmployeeRemoved', e.id, { name: e.name });
}
