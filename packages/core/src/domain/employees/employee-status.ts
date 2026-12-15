import { err, ok, type Result } from '../../shared/result.ts';
import type { EmployeeStatus } from './employee.ts';

/**
 * Allowed business-state transitions. Visual states (animations) are derived from these
 * in the renderer and never drive them (business logic does not wait for animations).
 */
export const STATUS_TRANSITIONS: { readonly [S in EmployeeStatus]: readonly EmployeeStatus[] } = {
  OFFLINE: ['WALKING', 'AVAILABLE'],
  AVAILABLE: [
    'WORKING',
    'FOCUSED',
    'WALKING',
    'WAITING',
    'IN_MEETING',
    'IN_INTERVIEW',
    'ON_BREAK',
    'AT_LEISURE',
    'OFFLINE',
  ],
  WORKING: ['FOCUSED', 'AVAILABLE', 'WALKING', 'WAITING', 'ON_BREAK'],
  FOCUSED: ['WORKING', 'AVAILABLE', 'WALKING'],
  WALKING: [
    'AVAILABLE',
    'WAITING',
    'WORKING',
    'IN_MEETING',
    'IN_INTERVIEW',
    'ON_BREAK',
    'AT_LEISURE',
    'OFFLINE',
  ],
  WAITING: ['AVAILABLE', 'WALKING', 'WORKING', 'IN_MEETING', 'IN_INTERVIEW'],
  IN_MEETING: ['AVAILABLE', 'WALKING'],
  IN_INTERVIEW: ['AVAILABLE', 'WALKING'],
  ON_BREAK: ['AVAILABLE', 'WALKING', 'AT_LEISURE', 'OFFLINE'],
  AT_LEISURE: ['AVAILABLE', 'WALKING', 'ON_BREAK'],
};

export interface InvalidTransition {
  readonly code: 'INVALID_STATUS_TRANSITION';
  readonly from: EmployeeStatus;
  readonly to: EmployeeStatus;
}

export function canTransition(from: EmployeeStatus, to: EmployeeStatus): boolean {
  return STATUS_TRANSITIONS[from].includes(to);
}

export function validateTransition(
  from: EmployeeStatus,
  to: EmployeeStatus,
): Result<EmployeeStatus, InvalidTransition> {
  return canTransition(from, to) ? ok(to) : err({ code: 'INVALID_STATUS_TRANSITION', from, to });
}
