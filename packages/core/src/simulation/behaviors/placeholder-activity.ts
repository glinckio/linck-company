import { changeEmployeeStatus } from '../../application/commands/employee-status.service.ts';
import type { EmployeeStatus } from '../../domain/employees/employee.ts';
import type { Behavior } from '../engine/engine-context.ts';

/**
 * PLACEHOLDER (Phase 0): makes the office look alive by toggling employees between
 * AVAILABLE / WORKING / FOCUSED at random (seeded → deterministic).
 * Replaced in Phase 3 by schedules, tasks and routines.
 */
export function placeholderActivity(probabilityPerMinute = 0.03): Behavior {
  return {
    name: 'placeholder-activity',
    tick(ctx) {
      for (const employee of Object.values(ctx.state.employees)) {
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
