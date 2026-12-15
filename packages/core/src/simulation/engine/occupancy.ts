import { err, ok, type Result } from '../../shared/result.ts';
import type { SimState } from './sim-state.ts';

export type OccupancyError =
  | { readonly code: 'SLOT_OCCUPIED'; readonly slotId: string; readonly by: string }
  | { readonly code: 'UNKNOWN_SLOT'; readonly slotId: string };

/** Checks whether `employeeId` may take `slotId`. Pure: does not mutate. */
export function checkSlotAvailable(
  occupancy: Readonly<Record<string, string>>,
  knownSlots: ReadonlySet<string>,
  slotId: string,
  employeeId: string,
): Result<void, OccupancyError> {
  if (!knownSlots.has(slotId)) return err({ code: 'UNKNOWN_SLOT', slotId });
  const by = occupancy[slotId];
  if (by !== undefined && by !== employeeId) return err({ code: 'SLOT_OCCUPIED', slotId, by });
  return ok(undefined);
}

/** Moves the employee into `slotId`, releasing any slot they held before. */
export function occupySlot(state: SimState, slotId: string, employeeId: string): void {
  releaseSlotsOf(state, employeeId);
  state.occupancy[slotId] = employeeId;
  const employee = state.employees[employeeId];
  if (employee) employee.location.slotId = slotId;
}

export function releaseSlotsOf(state: SimState, employeeId: string): void {
  for (const [slotId, by] of Object.entries(state.occupancy)) {
    if (by === employeeId) delete state.occupancy[slotId];
  }
  const employee = state.employees[employeeId];
  if (employee) employee.location.slotId = null;
}
