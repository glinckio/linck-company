import type { EmployeeStatus } from '../../domain/employees/employee.ts';
import { validateTransition } from '../../domain/employees/employee-status.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import type { EngineContext } from '../../simulation/engine/engine-context.ts';
import type { CommandError } from './commands.ts';

/** Single entry point for status changes, used by commands and behaviors alike. */
export function changeEmployeeStatus(
  ctx: EngineContext,
  employeeId: string,
  to: EmployeeStatus,
  reason: string,
): Result<void, CommandError> {
  const employee = ctx.state.employees[employeeId];
  if (!employee) return err({ code: 'UNKNOWN_EMPLOYEE', employeeId });
  const from = employee.status;
  const check = validateTransition(from, to);
  if (!check.ok) return err(check.error);
  employee.status = to;
  ctx.emit('EmployeeStatusChanged', employeeId, { from, to, reason });
  return ok(undefined);
}
