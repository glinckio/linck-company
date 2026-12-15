import { isHexColor } from '../../domain/departments/department.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import { assertNever } from '../../shared/types.ts';
import { isSimSpeed } from '../../simulation/clock/sim-time.ts';
import type { EngineContext } from '../../simulation/engine/engine-context.ts';
import { checkSlotAvailable, occupySlot } from '../../simulation/engine/occupancy.ts';
import type { Command, CommandError } from './commands.ts';
import { changeEmployeeStatus } from './employee-status.service.ts';

type Handled = Result<void, CommandError>;

export function handleCommand(ctx: EngineContext, command: Command): Handled {
  switch (command.type) {
    case 'CreateCompany':
      return createCompany(ctx, command);
    case 'CreateDepartment':
      return createDepartment(ctx, command);
    case 'CreateEmployee':
      return createEmployee(ctx, command);
    case 'ChangeEmployeeStatus':
      return changeEmployeeStatus(ctx, command.employeeId, command.to, command.reason);
    case 'PauseSimulation':
      return setPaused(ctx, true);
    case 'ResumeSimulation':
      return setPaused(ctx, false);
    case 'SetSimulationSpeed':
      return setSpeed(ctx, command.speed);
    default:
      return assertNever(command);
  }
}

const validName = (name: string) => name.trim().length > 0 && name.trim().length <= 80;

function createCompany(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'CreateCompany' }>,
): Handled {
  if (ctx.state.company) return err({ code: 'COMPANY_ALREADY_EXISTS' });
  if (!validName(cmd.name)) return err({ code: 'INVALID_NAME', field: 'name' });
  const id = ctx.nextId('company');
  ctx.state.company = { id, name: cmd.name.trim(), foundedAtMinute: ctx.state.clock.minute };
  ctx.emit('CompanyCreated', id, { name: cmd.name.trim() });
  return ok(undefined);
}

function createDepartment(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'CreateDepartment' }>,
): Handled {
  if (!ctx.state.company) return err({ code: 'COMPANY_REQUIRED' });
  if (!validName(cmd.name)) return err({ code: 'INVALID_NAME', field: 'name' });
  if (!isHexColor(cmd.color)) return err({ code: 'INVALID_COLOR', color: cmd.color });
  if (cmd.roomId !== null && !ctx.layout.rooms.has(cmd.roomId)) {
    return err({ code: 'UNKNOWN_ROOM', roomId: cmd.roomId });
  }
  const id = ctx.nextId('dept');
  const department = {
    id,
    name: cmd.name.trim(),
    kind: cmd.kind,
    color: cmd.color.toLowerCase(),
    roomId: cmd.roomId,
  };
  ctx.state.departments[id] = department;
  const { id: _id, ...payload } = department;
  ctx.emit('DepartmentCreated', id, payload);
  return ok(undefined);
}

function createEmployee(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'CreateEmployee' }>,
): Handled {
  const { state, layout } = ctx;
  if (!state.company) return err({ code: 'COMPANY_REQUIRED' });
  if (!validName(cmd.name)) return err({ code: 'INVALID_NAME', field: 'name' });
  if (!state.departments[cmd.departmentId]) {
    return err({ code: 'UNKNOWN_DEPARTMENT', departmentId: cmd.departmentId });
  }
  if (cmd.managerId !== null && !state.employees[cmd.managerId]) {
    return err({ code: 'UNKNOWN_EMPLOYEE', employeeId: cmd.managerId });
  }

  const workstation =
    cmd.workstationId === null ? null : layout.workstations.get(cmd.workstationId);
  if (cmd.workstationId !== null) {
    if (!workstation) return err({ code: 'UNKNOWN_WORKSTATION', workstationId: cmd.workstationId });
    const owner = Object.values(state.employees).find((e) => e.workstationId === cmd.workstationId);
    if (owner)
      return err({ code: 'WORKSTATION_TAKEN', workstationId: cmd.workstationId, by: owner.id });
  }

  const id = ctx.nextId('emp');
  if (workstation) {
    const seat = checkSlotAvailable(state.occupancy, layout.slotIds, workstation.seatSlotId, id);
    if (!seat.ok) {
      const by = seat.error.code === 'SLOT_OCCUPIED' ? seat.error.by : 'unknown';
      return err({ code: 'WORKSTATION_TAKEN', workstationId: workstation.id, by });
    }
  }

  state.employees[id] = {
    id,
    name: cmd.name.trim(),
    role: cmd.role,
    seniority: cmd.seniority,
    departmentId: cmd.departmentId,
    managerId: cmd.managerId,
    workstationId: cmd.workstationId,
    status: 'AVAILABLE',
    location: { roomId: workstation?.roomId ?? null, waypointId: null, slotId: null },
    hiredAtMinute: state.clock.minute,
  };
  if (workstation) occupySlot(state, workstation.seatSlotId, id);

  ctx.emit('EmployeeCreated', id, {
    name: cmd.name.trim(),
    role: cmd.role,
    seniority: cmd.seniority,
    departmentId: cmd.departmentId,
    managerId: cmd.managerId,
    workstationId: cmd.workstationId,
  });
  return ok(undefined);
}

function setPaused(ctx: EngineContext, paused: boolean): Handled {
  if (ctx.state.clock.paused === paused) return err({ code: 'NO_CHANGE' });
  ctx.state.clock.paused = paused;
  ctx.emit(paused ? 'SimulationPaused' : 'SimulationResumed', 'clock', {});
  return ok(undefined);
}

function setSpeed(ctx: EngineContext, speed: number): Handled {
  if (!isSimSpeed(speed)) return err({ code: 'INVALID_SPEED', speed });
  const from = ctx.state.clock.speed;
  if (from === speed) return err({ code: 'NO_CHANGE' });
  ctx.state.clock.speed = speed;
  ctx.emit('SimulationSpeedChanged', 'clock', { from, to: speed });
  return ok(undefined);
}
