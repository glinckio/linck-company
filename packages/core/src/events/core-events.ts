import type { DepartmentKind } from '../domain/departments/department.ts';
import type { EmployeeAppearance } from '../domain/employees/appearance.ts';
import type { EmployeeStatus, Role, Seniority } from '../domain/employees/employee.ts';
import type { SimSpeed } from '../simulation/clock/sim-time.ts';
import type { DomainEvent } from './domain-event.ts';

export type CompanyCreated = DomainEvent<'CompanyCreated', { name: string }>;

export type DepartmentCreated = DomainEvent<
  'DepartmentCreated',
  { name: string; kind: DepartmentKind; color: string; roomId: string | null }
>;

export type EmployeeCreated = DomainEvent<
  'EmployeeCreated',
  {
    name: string;
    role: Role;
    seniority: Seniority;
    departmentId: string;
    managerId: string | null;
    workstationId: string | null;
  }
>;

export type EmployeeStatusChanged = DomainEvent<
  'EmployeeStatusChanged',
  { from: EmployeeStatus; to: EmployeeStatus; reason: string }
>;

export type EmployeeMovementStarted = DomainEvent<
  'EmployeeMovementStarted',
  {
    fromRoomId: string | null;
    toRoomId: string;
    targetSlotId: string | null;
    /** Path length in meters. */
    distance: number;
    reason: string;
  }
>;

export type EmployeeArrived = DomainEvent<
  'EmployeeArrived',
  { roomId: string; slotId: string | null }
>;

export type EmployeeAppearanceChanged = DomainEvent<
  'EmployeeAppearanceChanged',
  { appearance: EmployeeAppearance }
>;

export type SimulationPaused = DomainEvent<'SimulationPaused', Record<string, never>>;
export type SimulationResumed = DomainEvent<'SimulationResumed', Record<string, never>>;
export type SimulationSpeedChanged = DomainEvent<
  'SimulationSpeedChanged',
  { from: SimSpeed; to: SimSpeed }
>;
/** Sampled clock event (once per virtual hour) to avoid flooding consumers every tick. */
export type SimulationHourChanged = DomainEvent<
  'SimulationHourChanged',
  { day: number; hour: number }
>;

export type CoreEvent =
  | CompanyCreated
  | DepartmentCreated
  | EmployeeCreated
  | EmployeeStatusChanged
  | EmployeeMovementStarted
  | EmployeeArrived
  | EmployeeAppearanceChanged
  | SimulationPaused
  | SimulationResumed
  | SimulationSpeedChanged
  | SimulationHourChanged;

export type CoreEventType = CoreEvent['type'];
export type CoreEventOf<T extends CoreEventType> = Extract<CoreEvent, { type: T }>;

/** Current schema version per event type. Bump when a payload shape changes. */
export const EVENT_SCHEMA_VERSIONS: { readonly [K in CoreEventType]: number } = {
  CompanyCreated: 1,
  DepartmentCreated: 1,
  EmployeeCreated: 1,
  EmployeeStatusChanged: 1,
  EmployeeMovementStarted: 1,
  EmployeeArrived: 1,
  EmployeeAppearanceChanged: 1,
  SimulationPaused: 1,
  SimulationResumed: 1,
  SimulationSpeedChanged: 1,
  SimulationHourChanged: 1,
};
