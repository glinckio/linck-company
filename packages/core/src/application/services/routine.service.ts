import { type Employee, isBusyAgent } from '../../domain/employees/employee.ts';
import { canTransition } from '../../domain/employees/employee-status.ts';
import type { RoutineIntent } from '../../domain/employees/routine.ts';
import { routineIntentAt } from '../../domain/employees/routine.ts';
import { simCalendar } from '../../simulation/clock/sim-time.ts';
import type { EngineContext } from '../../simulation/engine/engine-context.ts';
import { freeSlotsInRoom, startMovement } from '../../simulation/movement/movement.ts';
import { changeEmployeeStatus } from '../commands/employee-status.service.ts';

export const CAFE_ROOM_ID = 'room.cafe';

/** Routine intent for an employee right now (OUT for visitors, DESK for busy agents). */
export function currentIntent(ctx: EngineContext, e: Employee): RoutineIntent {
  if (!e.routine) return 'OUT';
  if (isBusyAgent(e)) return 'DESK';
  const cal = simCalendar(ctx.state.startDate, ctx.state.clock.minute);
  return routineIntentAt(e.routine, cal.weekday, cal.hour * 60 + cal.minute);
}

/**
 * Moves the employee to where the routine wants them. Failures are tolerated (a full
 * cafe just means the break is skipped); the next routine change tries again.
 */
export function applyRoutineIntent(ctx: EngineContext, e: Employee, intent: RoutineIntent): void {
  switch (intent) {
    case 'OUT': {
      if (e.location.roomId === null && !e.movement) {
        if (e.status !== 'OFFLINE' && canTransition(e.status, 'OFFLINE')) {
          changeEmployeeStatus(ctx, e.id, 'OFFLINE', 'fim do expediente');
        }
        return;
      }
      startMovement(ctx, e.id, { kind: 'EXIT' }, 'fim do expediente', {
        arrivalStatus: 'OFFLINE',
      });
      return;
    }
    case 'DESK': {
      if (!e.workstationId) return;
      const reason = e.location.roomId === null ? 'chegada ao escritório' : 'volta para a mesa';
      startMovement(ctx, e.id, { kind: 'WORKSTATION' }, reason);
      return;
    }
    case 'LUNCH': {
      const free = freeSlotsInRoom(ctx.state, ctx.layout, CAFE_ROOM_ID, e.id).filter(
        (s) => s.slotKind === 'SIT',
      );
      if (free.length > 0 && ctx.random.chance(0.5)) {
        const slot = ctx.random.pick(free);
        startMovement(ctx, e.id, { kind: 'SLOT', slotId: slot.slotId }, 'almoço na copa', {
          arrivalStatus: 'ON_BREAK',
        });
      } else {
        startMovement(ctx, e.id, { kind: 'EXIT' }, 'almoço fora', { arrivalStatus: 'ON_BREAK' });
      }
      return;
    }
    case 'BREAK': {
      if (e.status === 'FOCUSED' && ctx.random.chance(0.5)) return; // stays in the zone
      const free = freeSlotsInRoom(ctx.state, ctx.layout, CAFE_ROOM_ID, e.id);
      if (free.length === 0) return;
      const slot = ctx.random.pick(free);
      const reason = slot.objectKind === 'SOFA' ? 'descanso no sofá' : 'pausa para café';
      startMovement(ctx, e.id, { kind: 'SLOT', slotId: slot.slotId }, reason);
      return;
    }
  }
}

/** After a meeting (or a cancelled call), go back to whatever the routine says now. */
export function returnToRoutine(ctx: EngineContext, e: Employee): void {
  const intent = currentIntent(ctx, e);
  e.routineIntent = intent;
  applyRoutineIntent(ctx, e, intent);
}
