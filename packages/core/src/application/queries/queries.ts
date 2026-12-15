import type { Employee, EmployeeStatus } from '../../domain/employees/employee.ts';
import type { DeepReadonly } from '../../shared/types.ts';
import type { SimState } from '../../simulation/engine/sim-state.ts';

type State = DeepReadonly<SimState>;

export function listEmployees(state: State): DeepReadonly<Employee>[] {
  return Object.values(state.employees);
}

export function employeesByDepartment(
  state: State,
  departmentId: string,
): DeepReadonly<Employee>[] {
  return listEmployees(state).filter((e) => e.departmentId === departmentId);
}

export function countByStatus(state: State): Partial<Record<EmployeeStatus, number>> {
  const counts: Partial<Record<EmployeeStatus, number>> = {};
  for (const e of listEmployees(state)) counts[e.status] = (counts[e.status] ?? 0) + 1;
  return counts;
}

export function occupantOfSlot(state: State, slotId: string): string | null {
  return state.occupancy[slotId] ?? null;
}
