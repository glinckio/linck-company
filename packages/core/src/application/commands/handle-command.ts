import { isHexColor } from '../../domain/departments/department.ts';
import { isValidAppearance, randomAppearance } from '../../domain/employees/appearance.ts';
import { AGENT_ENGINES, type Employee } from '../../domain/employees/employee.ts';
import { routineFor } from '../../domain/employees/routine.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import { assertNever } from '../../shared/types.ts';
import { isSimSpeed } from '../../simulation/clock/sim-time.ts';
import type { EngineContext } from '../../simulation/engine/engine-context.ts';
import { checkSlotAvailable, occupySlot } from '../../simulation/engine/occupancy.ts';
import { startMovement } from '../../simulation/movement/movement.ts';
import { setAgentActivity } from '../services/agent.service.ts';
import {
  addAgendaItem,
  addDirectorTask,
  cancelAgendaItem,
  closeDirectorTask,
  removeAgendaSource,
  syncExternalAgenda,
} from '../services/director.service.ts';
import {
  closeJobPosition,
  hireCandidate,
  openJobPosition,
  rejectCandidate,
  scheduleInterview,
} from '../services/hiring.service.ts';
import { bookMeeting, cancelMeeting } from '../services/meeting.service.ts';
import { currentIntent } from '../services/routine.service.ts';
import { dismissEmployee, updateAssignment } from '../services/team.service.ts';
import {
  approveTask,
  assignTask,
  changeTaskStatus,
  createProject,
  createTask,
  requestTaskChanges,
  setProjectRepository,
  setProjectStatus,
} from '../services/work.service.ts';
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
    case 'UpdateEmployeeAppearance':
      return updateAppearance(ctx, command);
    case 'MoveEmployee':
      return startMovement(
        ctx,
        command.employeeId,
        command.destination,
        command.reason ?? 'ordem do diretor',
      );
    case 'PauseSimulation':
      return setPaused(ctx, true);
    case 'ResumeSimulation':
      return setPaused(ctx, false);
    case 'SetSimulationSpeed':
      return setSpeed(ctx, command.speed);
    case 'CreateProject':
      return createProject(ctx, command);
    case 'SetProjectRepository':
      return setProjectRepository(ctx, command);
    case 'SetProjectStatus':
      return setProjectStatus(ctx, command);
    case 'SetAgentActivity':
      return setAgentActivity(ctx, command);
    case 'CreateTask':
      return createTask(ctx, command);
    case 'AssignTask':
      return assignTask(ctx, command);
    case 'ChangeTaskStatus':
      return changeTaskStatus(ctx, command);
    case 'ApproveTask':
      return approveTask(ctx, command);
    case 'RequestTaskChanges':
      return requestTaskChanges(ctx, command);
    case 'ScheduleMeeting': {
      const r = bookMeeting(ctx, { ...command, projectId: command.projectId ?? null });
      return r.ok ? ok(undefined) : r;
    }
    case 'CancelMeeting':
      return cancelMeeting(ctx, command.meetingId);
    case 'CreateRecurringMeeting':
      return createRecurringMeeting(ctx, command);
    case 'DeleteRecurringMeeting':
      if (!ctx.state.recurringMeetings[command.recurringMeetingId]) {
        return err({ code: 'UNKNOWN_MEETING', meetingId: command.recurringMeetingId });
      }
      delete ctx.state.recurringMeetings[command.recurringMeetingId];
      return ok(undefined);
    case 'AddAgendaItem':
      return addAgendaItem(ctx, command);
    case 'CancelAgendaItem':
      return cancelAgendaItem(ctx, command);
    case 'SyncExternalAgenda':
      return syncExternalAgenda(ctx, command);
    case 'RemoveAgendaSource':
      return removeAgendaSource(ctx, command.source);
    case 'AddDirectorTask':
      return addDirectorTask(ctx, command);
    case 'CompleteDirectorTask':
      return closeDirectorTask(ctx, command.directorTaskId, 'DONE');
    case 'CancelDirectorTask':
      return closeDirectorTask(ctx, command.directorTaskId, 'CANCELLED');
    case 'OpenJobPosition':
      return openJobPosition(ctx, command);
    case 'ScheduleInterview':
      return scheduleInterview(ctx, command);
    case 'HireCandidate':
      return hireCandidate(ctx, command);
    case 'RejectCandidate':
      return rejectCandidate(ctx, command);
    case 'CloseJobPosition':
      return closeJobPosition(ctx, command);
    case 'UpdateEmployeeAssignment':
      return updateAssignment(ctx, command);
    case 'DismissEmployee':
      return dismissEmployee(ctx, command);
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
  const directorName = cmd.directorName?.trim() || 'Diretor';
  if (!validName(directorName)) return err({ code: 'INVALID_NAME', field: 'directorName' });
  const id = ctx.nextId('company');
  ctx.state.company = {
    id,
    name: cmd.name.trim(),
    directorName,
    foundedAtMinute: ctx.state.clock.minute,
  };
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
    if (workstation.reserved) {
      return err({ code: 'WORKSTATION_RESERVED', workstationId: cmd.workstationId });
    }
  }
  const skills = (cmd.skills ?? []).map((s) => s.trim());
  if (skills.length > 8 || skills.some((s) => s.length === 0 || s.length > 30)) {
    return err({ code: 'INVALID_FIELD', field: 'skills' });
  }

  if (cmd.appearance !== undefined && !isValidAppearance(cmd.appearance)) {
    return err({ code: 'INVALID_APPEARANCE' });
  }
  if (cmd.agent !== undefined && !AGENT_ENGINES.includes(cmd.agent.engine)) {
    return err({ code: 'INVALID_FIELD', field: 'agent' });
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
    location: { roomId: null, waypointId: null, slotId: null },
    position: { x: 0, z: 0 },
    heading: 0,
    movement: null,
    appearance: cmd.appearance ? { ...cmd.appearance } : randomAppearance(ctx.random),
    hiredAtMinute: state.clock.minute,
    employment: 'STAFF',
    skills,
    routine: routineFor(id),
    routineIntent: 'DESK',
    currentTaskId: null,
    meetingId: null,
    departing: false,
    agent: cmd.agent ? { engine: cmd.agent.engine, activity: null } : null,
  };
  const employee = state.employees[id] as Employee;
  employee.routineIntent = currentIntent(ctx, employee);
  const seatPlacement = workstation ? layout.slots.get(workstation.seatSlotId) : undefined;
  if (seatPlacement) {
    employee.position = { ...seatPlacement.stand };
    employee.heading = seatPlacement.heading;
    employee.location = {
      roomId: seatPlacement.roomId,
      waypointId: seatPlacement.accessWaypointId,
      slotId: null,
    };
  } else {
    const entrance = layout.waypoints.get(layout.layout.entranceWaypointId);
    employee.position = entrance ? { ...entrance.position } : { x: 0, z: 0 };
    employee.location = {
      roomId: entrance?.roomId ?? null,
      waypointId: entrance?.id ?? null,
      slotId: null,
    };
  }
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

function updateAppearance(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'UpdateEmployeeAppearance' }>,
): Handled {
  const employee = ctx.state.employees[cmd.employeeId];
  if (!employee) return err({ code: 'UNKNOWN_EMPLOYEE', employeeId: cmd.employeeId });
  const next = { ...employee.appearance, ...cmd.appearance };
  if (!isValidAppearance(next)) return err({ code: 'INVALID_APPEARANCE' });
  if (JSON.stringify(next) === JSON.stringify(employee.appearance))
    return err({ code: 'NO_CHANGE' });
  employee.appearance = next;
  ctx.emit('EmployeeAppearanceChanged', employee.id, { appearance: { ...next } });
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

function createRecurringMeeting(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'CreateRecurringMeeting' }>,
): Handled {
  const { state, layout } = ctx;
  if (!validName(cmd.title)) return err({ code: 'INVALID_NAME', field: 'title' });
  const room = layout.rooms.get(cmd.roomId);
  if (!room) return err({ code: 'UNKNOWN_ROOM', roomId: cmd.roomId });
  if (!Number.isInteger(cmd.minuteOfDay) || cmd.minuteOfDay < 0 || cmd.minuteOfDay >= 24 * 60) {
    return err({ code: 'INVALID_FIELD', field: 'minuteOfDay' });
  }
  if (
    !Number.isInteger(cmd.durationMinutes) ||
    cmd.durationMinutes < 5 ||
    cmd.durationMinutes > 480
  ) {
    return err({ code: 'INVALID_FIELD', field: 'durationMinutes' });
  }
  if (
    cmd.weekdays.length === 0 ||
    cmd.weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
  ) {
    return err({ code: 'INVALID_FIELD', field: 'weekdays' });
  }
  if (cmd.participantIds.length === 0)
    return err({ code: 'INVALID_FIELD', field: 'participantIds' });
  for (const pid of cmd.participantIds) {
    if (!state.employees[pid]) return err({ code: 'UNKNOWN_EMPLOYEE', employeeId: pid });
  }
  const id = ctx.nextId('rec');
  state.recurringMeetings[id] = {
    id,
    title: cmd.title.trim(),
    kind: cmd.kind,
    roomId: cmd.roomId,
    minuteOfDay: cmd.minuteOfDay,
    durationMinutes: cmd.durationMinutes,
    participantIds: [...cmd.participantIds],
    weekdays: [...cmd.weekdays],
    withDirector: cmd.withDirector ?? false,
  };
  // Today's instance is created by the recurring-meetings behavior on the next step.
  state.recurringDay = -1;
  return ok(undefined);
}
