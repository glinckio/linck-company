import { type DeepReadonly, type Employee, INITIAL_LAYOUT } from '@empresa/core';

/** Desks that can be assigned (not reserved, nobody owns them), in layout order. */
export function freeDesks(employees: readonly DeepReadonly<Employee>[]): string[] {
  const owned = new Set(employees.map((e) => e.workstationId));
  return INITIAL_LAYOUT.workstations
    .filter((w) => !w.reserved && !owned.has(w.id))
    .map((w) => w.id);
}
