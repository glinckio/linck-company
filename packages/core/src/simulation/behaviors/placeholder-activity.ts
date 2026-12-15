import { changeEmployeeStatus } from '../../application/commands/employee-status.service.ts';
import type { Employee, EmployeeStatus } from '../../domain/employees/employee.ts';
import type { Behavior, EngineContext } from '../engine/engine-context.ts';
import { freeSlotsInRoom, startMovement } from '../movement/movement.ts';

/** True when the employee is idle at their own desk (not walking). */
function atOwnDesk(ctx: EngineContext, e: Employee): boolean {
  if (e.movement || !e.workstationId) return false;
  return ctx.layout.workstations.get(e.workstationId)?.seatSlotId === e.location.slotId;
}

/**
 * PLACEHOLDER (Phase 0): makes the office look alive by toggling employees who sit at
 * their own desk between AVAILABLE / WORKING / FOCUSED at random (seeded → deterministic).
 * Replaced in Phase 3 by schedules, tasks and routines.
 */
export function placeholderActivity(probabilityPerMinute = 0.03): Behavior {
  return {
    name: 'placeholder-activity',
    tick(ctx) {
      for (const employee of Object.values(ctx.state.employees)) {
        if (!atOwnDesk(ctx, employee)) continue;
        if (!ctx.random.chance(probabilityPerMinute)) continue;
        const next = pickNext(employee.status, ctx.random.next());
        if (next) changeEmployeeStatus(ctx, employee.id, next, 'placeholder-activity');
      }
    },
  };
}

function pickNext(status: EmployeeStatus, roll: number): EmployeeStatus | null {
  switch (status) {
    case 'AVAILABLE':
      return 'WORKING';
    case 'WORKING':
      return roll < 0.5 ? 'FOCUSED' : 'AVAILABLE';
    case 'FOCUSED':
      return 'WORKING';
    default:
      return null;
  }
}

export interface PlaceholderBreakOptions {
  /** Chance per minute that someone working at their desk goes for a coffee. */
  leaveChance: number;
  /** Chance per minute that someone on a break goes back to their desk. */
  returnChance: number;
  cafeRoomId: string;
}

/**
 * PLACEHOLDER (Phase 2): occasional coffee breaks so movement is visible without user
 * input. Replaced in Phase 3 by schedules (breaks, lunch, meetings).
 */
export function placeholderBreaks(options: Partial<PlaceholderBreakOptions> = {}): Behavior {
  const { leaveChance, returnChance, cafeRoomId } = {
    leaveChance: 0.004,
    returnChance: 0.06,
    cafeRoomId: 'room.cafe',
    ...options,
  };
  return {
    name: 'placeholder-breaks',
    tick(ctx) {
      for (const employee of Object.values(ctx.state.employees)) {
        if (employee.movement) continue;
        if (employee.status === 'ON_BREAK' && employee.location.roomId === cafeRoomId) {
          if (employee.workstationId && ctx.random.chance(returnChance)) {
            startMovement(ctx, employee.id, { kind: 'WORKSTATION' }, 'fim do intervalo');
          }
          continue;
        }
        if (!atOwnDesk(ctx, employee) || employee.status === 'FOCUSED') continue;
        if (!ctx.random.chance(leaveChance)) continue;
        const free = freeSlotsInRoom(ctx.state, ctx.layout, cafeRoomId, employee.id);
        if (free.length === 0) continue;
        const slot = ctx.random.pick(free);
        startMovement(ctx, employee.id, { kind: 'SLOT', slotId: slot.slotId }, 'pausa para café');
      }
    },
  };
}
