import type { Company } from '../../domain/company/company.ts';
import type { Department } from '../../domain/departments/department.ts';
import type { Employee } from '../../domain/employees/employee.ts';
import type { Sequences } from '../../shared/sequences.ts';
import type { ClockState } from '../clock/sim-time.ts';

/** v2 (Phase 2): employees gained position, heading and movement. */
export const SIM_STATE_SCHEMA_VERSION = 2;

/**
 * Entire business state. Must stay JSON-serializable (no classes, Maps, Dates or functions)
 * so it can be snapshotted, persisted and restored deterministically.
 */
export interface SimState {
  schemaVersion: number;
  layoutId: string;
  startDate: string;
  clock: ClockState;
  rngState: number;
  sequences: Sequences;
  eventSequence: number;
  company: Company | null;
  departments: Record<string, Department>;
  employees: Record<string, Employee>;
  /** slotId → employeeId (occupied, or reserved by someone walking there). */
  occupancy: Record<string, string>;
}
