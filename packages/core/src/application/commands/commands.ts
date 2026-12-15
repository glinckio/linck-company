import type { DepartmentKind } from '../../domain/departments/department.ts';
import type { EmployeeAppearance } from '../../domain/employees/appearance.ts';
import type { EmployeeStatus, Role, Seniority } from '../../domain/employees/employee.ts';
import type { SimSpeed } from '../../simulation/clock/sim-time.ts';
import type { Destination } from '../../simulation/movement/movement.ts';

export type Command =
  | { type: 'CreateCompany'; name: string }
  | {
      type: 'CreateDepartment';
      name: string;
      kind: DepartmentKind;
      color: string;
      roomId: string | null;
    }
  | {
      type: 'CreateEmployee';
      name: string;
      role: Role;
      seniority: Seniority;
      departmentId: string;
      managerId: string | null;
      workstationId: string | null;
      /** Omitted → deterministic random appearance. */
      appearance?: EmployeeAppearance;
    }
  | { type: 'ChangeEmployeeStatus'; employeeId: string; to: EmployeeStatus; reason: string }
  | {
      type: 'UpdateEmployeeAppearance';
      employeeId: string;
      appearance: Partial<EmployeeAppearance>;
    }
  | { type: 'MoveEmployee'; employeeId: string; destination: Destination; reason?: string }
  | { type: 'PauseSimulation' }
  | { type: 'ResumeSimulation' }
  | { type: 'SetSimulationSpeed'; speed: SimSpeed };

export type CommandType = Command['type'];

export type CommandError =
  | { readonly code: 'COMPANY_ALREADY_EXISTS' }
  | { readonly code: 'COMPANY_REQUIRED' }
  | { readonly code: 'INVALID_NAME'; readonly field: string }
  | { readonly code: 'INVALID_COLOR'; readonly color: string }
  | { readonly code: 'UNKNOWN_ROOM'; readonly roomId: string }
  | { readonly code: 'UNKNOWN_DEPARTMENT'; readonly departmentId: string }
  | { readonly code: 'UNKNOWN_EMPLOYEE'; readonly employeeId: string }
  | { readonly code: 'UNKNOWN_WORKSTATION'; readonly workstationId: string }
  | { readonly code: 'WORKSTATION_TAKEN'; readonly workstationId: string; readonly by: string }
  | {
      readonly code: 'INVALID_STATUS_TRANSITION';
      readonly from: EmployeeStatus;
      readonly to: EmployeeStatus;
    }
  | { readonly code: 'INVALID_SPEED'; readonly speed: number }
  | { readonly code: 'INVALID_APPEARANCE' }
  | { readonly code: 'UNKNOWN_SLOT'; readonly slotId: string }
  | { readonly code: 'SLOT_UNAVAILABLE'; readonly slotId: string }
  | { readonly code: 'NO_FREE_SLOT'; readonly roomId: string }
  | { readonly code: 'NO_WORKSTATION'; readonly employeeId: string }
  | { readonly code: 'NO_ROUTE'; readonly employeeId: string }
  | { readonly code: 'NO_CHANGE' };
