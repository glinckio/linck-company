import type { CommandError } from '../../application/commands/commands.ts';
import { changeEmployeeStatus } from '../../application/commands/employee-status.service.ts';
import type { Employee, EmployeeStatus, PathPoint } from '../../domain/employees/employee.ts';
import { canTransition } from '../../domain/employees/employee-status.ts';
import type { Vec2 } from '../../domain/world/layout.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import type { EngineContext } from '../engine/engine-context.ts';
import type { LayoutIndex } from '../engine/layout-index.ts';
import { releaseSlotsOf } from '../engine/occupancy.ts';
import type { SimState } from '../engine/sim-state.ts';
import {
  findWaypointRoute,
  normalizeAngle,
  pathLength,
  pushPoint,
  type SlotPlacement,
  walkBudgetPerStep,
} from './navigation.ts';

/** Where an employee is asked to go. The engine picks the concrete seat. */
export type Destination =
  | { readonly kind: 'WORKSTATION' }
  | { readonly kind: 'ROOM'; readonly roomId: string }
  | { readonly kind: 'SLOT'; readonly slotId: string }
  /** Stand at a navigation point (e.g. to call people in a department). */
  | { readonly kind: 'WAYPOINT'; readonly waypointId: string }
  /** Leave the building through the entrance. */
  | { readonly kind: 'EXIT' };

export interface MovementOptions {
  /** Business status on arrival (defaults to what the destination implies). */
  arrivalStatus?: EmployeeStatus;
}

/** Resolved end of a walk: a slot, or a bare waypoint (slotId null). */
interface Target {
  slotId: string | null;
  roomId: string;
  stand: Vec2;
  heading: number;
  approach: Vec2[];
  accessWaypointId: string;
  exits: boolean;
  placement: SlotPlacement | null;
}

function slotTarget(p: SlotPlacement): Target {
  return {
    slotId: p.slotId,
    roomId: p.roomId,
    stand: p.stand,
    heading: p.heading,
    approach: p.approach,
    accessWaypointId: p.accessWaypointId,
    exits: false,
    placement: p,
  };
}

/** Steps spent standing up before walking away from a seat. */
export const STAND_UP_STEPS = 1;

/**
 * True when `employeeId` may use `slotId`: it is free (or already theirs) and it is not
 * somebody else's personal workstation seat.
 */
export function isSlotUsableBy(
  state: SimState,
  layout: LayoutIndex,
  slotId: string,
  employeeId: string,
): boolean {
  const by = state.occupancy[slotId];
  if (by !== undefined && by !== employeeId) return false;
  const ws = layout.workstationBySeat.get(slotId);
  if (!ws) return true;
  if (ws.reserved) return false;
  const owner = Object.values(state.employees).find((e) => e.workstationId === ws.id);
  return !owner || owner.id === employeeId;
}

/** Free usable slots of a room (sit/use), in id order. */
export function freeSlotsInRoom(
  state: SimState,
  layout: LayoutIndex,
  roomId: string,
  employeeId: string,
): SlotPlacement[] {
  const out: SlotPlacement[] = [];
  for (const p of layout.slots.values()) {
    if (p.roomId !== roomId || p.slotKind === 'STAND') continue;
    if (isSlotUsableBy(state, layout, p.slotId, employeeId)) out.push(p);
  }
  return out.sort((a, b) => (a.slotId < b.slotId ? -1 : a.slotId > b.slotId ? 1 : 0));
}

function resolveDestination(
  ctx: EngineContext,
  employee: Employee,
  destination: Destination,
): Result<Target, CommandError> {
  const { state, layout } = ctx;
  switch (destination.kind) {
    case 'WORKSTATION': {
      const ws = employee.workstationId ? layout.workstations.get(employee.workstationId) : null;
      if (!ws) return err({ code: 'NO_WORKSTATION', employeeId: employee.id });
      return resolveDestination(ctx, employee, { kind: 'SLOT', slotId: ws.seatSlotId });
    }
    case 'SLOT': {
      const placement = layout.slots.get(destination.slotId);
      if (!placement) return err({ code: 'UNKNOWN_SLOT', slotId: destination.slotId });
      if (!isSlotUsableBy(state, layout, placement.slotId, employee.id)) {
        return err({ code: 'SLOT_UNAVAILABLE', slotId: placement.slotId });
      }
      return ok(slotTarget(placement));
    }
    case 'ROOM': {
      if (!layout.rooms.has(destination.roomId)) {
        return err({ code: 'UNKNOWN_ROOM', roomId: destination.roomId });
      }
      const own = employee.workstationId ? layout.workstations.get(employee.workstationId) : null;
      if (own && own.roomId === destination.roomId) {
        return resolveDestination(ctx, employee, { kind: 'WORKSTATION' });
      }
      const free = freeSlotsInRoom(state, layout, destination.roomId, employee.id);
      const first = free[0];
      if (!first) return err({ code: 'NO_FREE_SLOT', roomId: destination.roomId });
      return ok(slotTarget(first));
    }
    case 'WAYPOINT':
    case 'EXIT': {
      const id =
        destination.kind === 'EXIT' ? layout.layout.entranceWaypointId : destination.waypointId;
      const wp = layout.waypoints.get(id);
      if (!wp) return err({ code: 'UNKNOWN_WAYPOINT', waypointId: id });
      return ok({
        slotId: null,
        roomId: wp.roomId,
        stand: wp.position,
        heading: employee.heading,
        approach: [],
        accessWaypointId: wp.id,
        exits: destination.kind === 'EXIT',
        placement: null,
      });
    }
  }
}

/** Business status an employee takes when reaching `slot`. */
export function arrivalStatusFor(
  layout: LayoutIndex,
  employee: Employee,
  slot: Pick<SlotPlacement, 'slotId' | 'roomId' | 'objectKind'>,
): EmployeeStatus {
  if (slot.objectKind === 'SOFA' && layout.rooms.get(slot.roomId)?.kind === 'CAFE') {
    return 'AT_LEISURE';
  }
  const ws = layout.workstationBySeat.get(slot.slotId);
  if (ws && ws.id === employee.workstationId) return 'WORKING';
  switch (layout.rooms.get(slot.roomId)?.kind) {
    case 'MEETING':
      return 'IN_MEETING';
    case 'INTERVIEW':
      return 'IN_INTERVIEW';
    case 'CAFE':
      return 'ON_BREAK';
    default:
      return 'AVAILABLE';
  }
}

/**
 * Polyline from the employee's current position to `target.stand`, through the waypoint
 * graph. Every straight piece is one the layout guarantees to be free of furniture:
 * seat ⇄ approach points ⇄ access waypoint ⇄ graph edges.
 */
export function planPath(
  layout: LayoutIndex,
  employee: Employee,
  target: Pick<Target, 'accessWaypointId' | 'approach'>,
): PathPoint[] | null {
  const path: PathPoint[] = [];
  pushPoint(path, employee.position, null);
  let anchor: string | null = employee.location.waypointId;

  const moving = employee.movement;
  if (moving) {
    // Redirect mid-walk: keep walking the current path up to its next waypoint (a straight,
    // known-clear line); if none is left ahead, go back to the last waypoint passed.
    const ahead = moving.path.slice(moving.segment + 1);
    const idx = ahead.findIndex((p) => p.waypointId !== null);
    if (idx >= 0) {
      for (const p of ahead.slice(0, idx + 1)) pushPoint(path, p, p.waypointId);
      anchor = ahead[idx]?.waypointId ?? null;
    } else {
      const behind = [...moving.path].reverse().find((p) => p.waypointId !== null);
      if (behind) {
        pushPoint(path, behind, behind.waypointId);
        anchor = behind.waypointId;
      }
    }
  } else if (employee.location.slotId) {
    const current = layout.slots.get(employee.location.slotId);
    if (current) {
      for (const p of current.approach.slice(0, -1).reverse()) pushPoint(path, p, null);
      anchor = current.accessWaypointId;
    }
  }
  if (!anchor) return null;

  const route = findWaypointRoute(layout.waypoints, anchor, target.accessWaypointId);
  if (!route) return null;
  for (const id of route) {
    const w = layout.waypoints.get(id);
    if (w) pushPoint(path, w.position, id);
  }
  for (const p of target.approach) pushPoint(path, p, null);
  return path;
}

/**
 * Validates and starts a walk. The destination seat is reserved immediately, so two
 * people can never head for (or sit on) the same slot.
 */
export function startMovement(
  ctx: EngineContext,
  employeeId: string,
  destination: Destination,
  reason: string,
  options: MovementOptions = {},
): Result<void, CommandError> {
  const { state, layout } = ctx;
  const employee = state.employees[employeeId];
  if (!employee) return err({ code: 'UNKNOWN_EMPLOYEE', employeeId });

  const target = resolveDestination(ctx, employee, destination);
  if (!target.ok) return target;
  const slot = target.value;

  if (!employee.movement) {
    if (slot.slotId !== null && employee.location.slotId === slot.slotId) {
      return err({ code: 'NO_CHANGE' });
    }
    if (slot.exits && employee.location.roomId === null) return err({ code: 'NO_CHANGE' });
    if (
      slot.slotId === null &&
      !slot.exits &&
      employee.location.slotId === null &&
      employee.location.roomId !== null &&
      employee.location.waypointId === slot.accessWaypointId &&
      Math.hypot(employee.position.x - slot.stand.x, employee.position.z - slot.stand.z) < 1e-6
    ) {
      return err({ code: 'NO_CHANGE' });
    }
  }
  if (employee.status !== 'WALKING' && !canTransition(employee.status, 'WALKING')) {
    return err({ code: 'INVALID_STATUS_TRANSITION', from: employee.status, to: 'WALKING' });
  }
  const path = planPath(layout, employee, slot);
  if (!path) return err({ code: 'NO_ROUTE', employeeId });

  // --- all checks passed: mutate
  const wasSeated =
    !employee.movement &&
    employee.location.slotId !== null &&
    layout.slots.get(employee.location.slotId)?.slotKind === 'SIT';
  const fromRoomId = employee.location.roomId;
  releaseSlotsOf(state, employee.id);
  if (slot.slotId !== null) state.occupancy[slot.slotId] = employee.id; // reservation
  const defaultArrival: EmployeeStatus = slot.placement
    ? arrivalStatusFor(layout, employee, slot.placement)
    : slot.exits
      ? 'OFFLINE'
      : 'AVAILABLE';
  employee.movement = {
    path,
    segment: 0,
    progress: 0,
    delay: wasSeated ? STAND_UP_STEPS : 0,
    targetRoomId: slot.roomId,
    targetSlotId: slot.slotId,
    targetWaypointId: slot.accessWaypointId,
    targetHeading: slot.heading,
    arrivalStatus: options.arrivalStatus ?? defaultArrival,
    exits: slot.exits,
    reason,
  };
  if (employee.status !== 'WALKING') changeEmployeeStatus(ctx, employee.id, 'WALKING', reason);
  ctx.emit('EmployeeMovementStarted', employee.id, {
    fromRoomId,
    toRoomId: slot.exits ? null : slot.roomId,
    targetSlotId: slot.slotId,
    distance: Math.round(pathLength(path) * 100) / 100,
    reason,
  });
  return ok(undefined);
}

/** Advances one walking employee by one fixed step. */
export function stepMovement(ctx: EngineContext, employee: Employee): void {
  const m = employee.movement;
  if (!m) return;
  if (m.delay > 0) {
    m.delay -= 1;
    return;
  }
  let budget = walkBudgetPerStep(ctx.state.clock.speed);
  while (m.segment < m.path.length - 1) {
    const a = m.path[m.segment] as PathPoint;
    const b = m.path[m.segment + 1] as PathPoint;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length > 1e-9) employee.heading = normalizeAngle(Math.atan2(b.x - a.x, b.z - a.z));
    const left = length - m.progress;
    if (budget < left) {
      m.progress += budget;
      const t = length > 1e-9 ? m.progress / length : 1;
      employee.position = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
      return;
    }
    budget -= left;
    m.segment += 1;
    m.progress = 0;
    employee.position = { x: b.x, z: b.z };
    if (b.waypointId) {
      const room = ctx.layout.waypoints.get(b.waypointId)?.roomId;
      if (room) employee.location.roomId = room;
    }
  }
  arrive(ctx, employee);
}

function arrive(ctx: EngineContext, employee: Employee): void {
  const m = employee.movement;
  if (!m) return;
  const last = m.path[m.path.length - 1] as PathPoint;
  employee.position = { x: last.x, z: last.z };
  employee.heading = m.targetHeading;
  employee.location = {
    roomId: m.exits ? null : m.targetRoomId,
    waypointId: m.targetWaypointId,
    slotId: m.targetSlotId,
  };
  employee.movement = null;
  ctx.emit('EmployeeArrived', employee.id, {
    roomId: m.exits ? null : m.targetRoomId,
    slotId: m.targetSlotId,
  });
  if (employee.status !== m.arrivalStatus) {
    changeEmployeeStatus(ctx, employee.id, m.arrivalStatus, m.reason);
  }
}
