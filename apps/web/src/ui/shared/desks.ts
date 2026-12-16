import { type DeepReadonly, type Employee, type FloorId, INITIAL_LAYOUT } from '@empresa/core';
import { floorOfRoomId } from '../../world3d/floors.ts';

/** Desks that can be assigned (not reserved, nobody owns them), in layout order. */
export function freeDesks(employees: readonly DeepReadonly<Employee>[], floor?: FloorId): string[] {
  const owned = new Set(employees.map((e) => e.workstationId));
  return INITIAL_LAYOUT.workstations
    .filter((w) => !w.reserved && !owned.has(w.id))
    .filter((w) => !floor || floorOfRoomId(w.roomId) === floor)
    .map((w) => w.id);
}
