import { err, ok, type Result } from '../../shared/result.ts';
import type { EngineContext } from '../../simulation/engine/engine-context.ts';
import { releaseSlotsOf } from '../../simulation/engine/occupancy.ts';
import { startMovement } from '../../simulation/movement/movement.ts';
import type { Command, CommandError } from '../commands/commands.ts';
import { withdrawFromMeetings } from './meeting.service.ts';
import { sendAway } from './presence.service.ts';
import { floorOfEmployee, releaseTasksOf } from './work.service.ts';

type Handled = Result<void, CommandError>;

/** A desk can be given to `forId` when it exists, is not reserved and nobody else has it. */
export function checkWorkstationFree(
  ctx: EngineContext,
  workstationId: string,
  forId: string | null,
): Handled {
  const ws = ctx.layout.workstations.get(workstationId);
  if (!ws) return err({ code: 'UNKNOWN_WORKSTATION', workstationId });
  if (ws.reserved) return err({ code: 'WORKSTATION_RESERVED', workstationId });
  const owner = Object.values(ctx.state.employees).find(
    (e) => e.workstationId === workstationId && e.id !== forId,
  );
  if (owner) return err({ code: 'WORKSTATION_TAKEN', workstationId, by: owner.id });
  return ok(undefined);
}

/** Free desks (not reserved, no owner), in layout order. */
export function freeWorkstations(ctx: Pick<EngineContext, 'state' | 'layout'>): string[] {
  const owned = new Set(Object.values(ctx.state.employees).map((e) => e.workstationId));
  return ctx.layout.layout.workstations
    .filter((w) => !w.reserved && !owned.has(w.id))
    .map((w) => w.id);
}

function managesChain(ctx: EngineContext, employeeId: string, managerId: string): boolean {
  let current: string | null = managerId;
  for (let guard = 0; current && guard < 100; guard++) {
    if (current === employeeId) return true;
    current = ctx.state.employees[current]?.managerId ?? null;
  }
  return false;
}

export function updateAssignment(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'UpdateEmployeeAssignment' }>,
): Handled {
  const { state } = ctx;
  const e = state.employees[cmd.employeeId];
  if (!e) return err({ code: 'UNKNOWN_EMPLOYEE', employeeId: cmd.employeeId });
  if (e.employment !== 'STAFF' || e.departing) return err({ code: 'NOT_STAFF', employeeId: e.id });
  const departmentId = cmd.departmentId ?? e.departmentId;
  if (!state.departments[departmentId]) return err({ code: 'UNKNOWN_DEPARTMENT', departmentId });
  const managerId = cmd.managerId === undefined ? e.managerId : cmd.managerId;
  if (managerId !== null) {
    const m = state.employees[managerId];
    if (!m) return err({ code: 'UNKNOWN_EMPLOYEE', employeeId: managerId });
    if (m.employment !== 'STAFF' || m.departing)
      return err({ code: 'NOT_STAFF', employeeId: m.id });
    if (managesChain(ctx, e.id, managerId))
      return err({ code: 'INVALID_FIELD', field: 'managerId' });
  }
  const workstationId = cmd.workstationId === undefined ? e.workstationId : cmd.workstationId;
  if (workstationId !== null && workstationId !== e.workstationId) {
    const free = checkWorkstationFree(ctx, workstationId, e.id);
    if (!free.ok) return free;
  }
  if (
    departmentId === e.departmentId &&
    managerId === e.managerId &&
    workstationId === e.workstationId
  ) {
    return err({ code: 'NO_CHANGE' });
  }

  // --- validated: mutate
  const deskChanged = workstationId !== e.workstationId;
  const oldSeat = e.workstationId ? ctx.layout.workstations.get(e.workstationId)?.seatSlotId : null;
  const seatedAtOldDesk = !e.movement && oldSeat != null && e.location.slotId === oldSeat;
  const walkingToOldDesk =
    e.movement != null && oldSeat != null && e.movement.targetSlotId === oldSeat;
  const oldFloor = floorOfEmployee(ctx, e);
  e.departmentId = departmentId;
  e.managerId = managerId;
  e.workstationId = workstationId;
  ctx.emit('EmployeeAssignmentChanged', e.id, { departmentId, managerId, workstationId });
  // Changing floors means leaving that floor's work behind (floors never share work).
  const newFloor = floorOfEmployee(ctx, e);
  if (oldFloor !== newFloor) releaseTasksOf(ctx, e.id, 'mudou de andar', newFloor);
  if (deskChanged && (seatedAtOldDesk || walkingToOldDesk) && !e.meetingId) {
    if (workstationId) {
      startMovement(ctx, e.id, { kind: 'WORKSTATION' }, 'mudança de mesa');
    } else if (seatedAtOldDesk) {
      releaseSlotsOf(state, e.id);
    }
  }
  return ok(undefined);
}

export function dismissEmployee(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'DismissEmployee' }>,
): Handled {
  const { state } = ctx;
  const e = state.employees[cmd.employeeId];
  if (!e) return err({ code: 'UNKNOWN_EMPLOYEE', employeeId: cmd.employeeId });
  if (e.employment !== 'STAFF' || e.departing) return err({ code: 'NOT_STAFF', employeeId: e.id });

  releaseTasksOf(ctx, e.id);
  withdrawFromMeetings(ctx, e);
  for (const other of Object.values(state.employees)) {
    if (other.managerId === e.id) other.managerId = e.managerId;
  }
  e.workstationId = null;
  e.routine = null;
  e.routineIntent = 'OUT';
  ctx.emit('EmployeeDismissed', e.id, { name: e.name });
  sendAway(ctx, e, 'desligamento');
  return ok(undefined);
}
