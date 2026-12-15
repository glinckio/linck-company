import type { Behavior } from '../engine/engine-context.ts';
import { stepMovement } from '../movement/movement.ts';

/** Advances every ongoing walk by one step. Runs first so other behaviors see arrivals. */
export function movementBehavior(): Behavior {
  return {
    name: 'movement',
    tick(ctx) {
      for (const employee of Object.values(ctx.state.employees)) {
        if (employee.movement) stepMovement(ctx, employee);
      }
    },
  };
}
