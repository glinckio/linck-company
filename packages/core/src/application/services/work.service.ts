import type { Employee } from '../../domain/employees/employee.ts';
import {
  canTransitionTask,
  type Discipline,
  disciplineOf,
  isOpenTask,
  isValidRepository,
  PRIORITY_WEIGHT,
  PROJECT_STATUSES,
  type Task,
  type TaskStatus,
} from '../../domain/work/work.ts';
import { type FloorId, isProjectFloorId } from '../../domain/world/layout.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import type { EngineContext } from '../../simulation/engine/engine-context.ts';
import type { Command, CommandError } from '../commands/commands.ts';

type Handled = Result<void, CommandError>;
const validText = (s: string, max = 120) => s.trim().length > 0 && s.trim().length <= max;

/** Single entry point for task status changes (commands and behaviors). */
export function transitionTask(
  ctx: EngineContext,
  task: Task,
  to: TaskStatus,
  note: string,
): Result<void, CommandError> {
  const from = task.status;
  if (from === to) return err({ code: 'NO_CHANGE' });
  if (!canTransitionTask(from, to)) return err({ code: 'INVALID_TASK_TRANSITION', from, to });
  task.status = to;
  task.history.push({ minute: ctx.state.clock.minute, from, to, note });
  if (to === 'IN_REVIEW') task.reviewStartedAt = ctx.state.clock.minute;
  if (to !== 'IN_REVIEW') task.reviewStartedAt = null;
  if (to !== 'IN_PROGRESS' && task.assigneeId) {
    const assignee = ctx.state.employees[task.assigneeId];
    if (assignee?.currentTaskId === task.id) assignee.currentTaskId = null;
  }
  ctx.emit('TaskStatusChanged', task.id, {
    title: task.title,
    from,
    to,
    assigneeId: task.assigneeId,
    note,
  });
  return ok(undefined);
}

export function assignTaskTo(
  ctx: EngineContext,
  task: Task,
  assigneeId: string | null,
  reason: string,
): void {
  const previous = task.assigneeId;
  if (previous) {
    const prev = ctx.state.employees[previous];
    if (prev?.currentTaskId === task.id) prev.currentTaskId = null;
  }
  task.assigneeId = assigneeId;
  ctx.emit('TaskAssigned', task.id, {
    title: task.title,
    assigneeId,
    previousAssigneeId: previous,
    reason,
  });
  if (task.status === 'IN_PROGRESS') transitionTask(ctx, task, 'TODO', 'responsável alterado');
}

/** Links (or unlinks) the GitHub repository the agents work on. */
export function setProjectRepository(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'SetProjectRepository' }>,
): Handled {
  const project = ctx.state.projects[cmd.projectId];
  if (!project) return err({ code: 'UNKNOWN_PROJECT', projectId: cmd.projectId });
  const repository = cmd.repository?.trim() || null;
  if (repository !== null && !isValidRepository(repository)) {
    return err({ code: 'INVALID_FIELD', field: 'repository' });
  }
  if (project.repository === repository) return ok(undefined);
  const from = project.repository;
  project.repository = repository;
  ctx.emit('ProjectRepositoryChanged', project.id, { from, to: repository });
  return ok(undefined);
}

export function setProjectStatus(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'SetProjectStatus' }>,
): Handled {
  const project = ctx.state.projects[cmd.projectId];
  if (!project) return err({ code: 'UNKNOWN_PROJECT', projectId: cmd.projectId });
  if (!PROJECT_STATUSES.includes(cmd.status))
    return err({ code: 'INVALID_FIELD', field: 'status' });
  if (project.status === cmd.status) return ok(undefined);
  const from = project.status;
  project.status = cmd.status;
  ctx.emit('ProjectStatusChanged', project.id, { name: project.name, from, to: cmd.status });
  return ok(undefined);
}

export function createProject(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'CreateProject' }>,
): Handled {
  if (!ctx.state.company) return err({ code: 'COMPANY_REQUIRED' });
  if (!validText(cmd.name, 80)) return err({ code: 'INVALID_NAME', field: 'name' });
  if (cmd.client !== null && !validText(cmd.client, 80)) {
    return err({ code: 'INVALID_NAME', field: 'client' });
  }
  if (cmd.kind === 'FREELANCE' && cmd.client === null) {
    return err({ code: 'INVALID_FIELD', field: 'client' });
  }
  if (cmd.budget != null && !(cmd.budget >= 0))
    return err({ code: 'INVALID_FIELD', field: 'budget' });
  const repository = cmd.repository?.trim() || null;
  if (repository !== null && !isValidRepository(repository)) {
    return err({ code: 'INVALID_FIELD', field: 'repository' });
  }
  const floorId = cmd.floorId ?? 'floor.1';
  if (!isProjectFloorId(floorId) || !ctx.layout.layout.floors.some((f) => f.id === floorId)) {
    return err({ code: 'INVALID_FIELD', field: 'floorId' });
  }
  const id = ctx.nextId('prj');
  ctx.state.projects[id] = {
    id,
    name: cmd.name.trim(),
    client: cmd.client?.trim() ?? null,
    kind: cmd.kind,
    floorId,
    status: 'ACTIVE',
    description: cmd.description?.trim() ?? '',
    createdAtMinute: ctx.state.clock.minute,
    deadlineMinute: cmd.deadlineMinute ?? null,
    budget: cmd.budget ?? null,
    repository,
  };
  ctx.emit('ProjectCreated', id, {
    name: cmd.name.trim(),
    client: cmd.client?.trim() ?? null,
    kind: cmd.kind,
  });
  return ok(undefined);
}

/** Floor of an employee's desk (null without a desk). People work on their desk's floor. */
export function floorOfEmployee(ctx: EngineContext, e: Employee): FloorId | null {
  const ws = e.workstationId ? ctx.layout.workstations.get(e.workstationId) : undefined;
  return ws ? (ctx.layout.rooms.get(ws.roomId)?.floorId ?? null) : null;
}

function checkAssignee(ctx: EngineContext, assigneeId: string | null, floorId: FloorId): Handled {
  if (assigneeId === null) return ok(undefined);
  const e = ctx.state.employees[assigneeId];
  if (!e) return err({ code: 'UNKNOWN_EMPLOYEE', employeeId: assigneeId });
  if (e.employment !== 'STAFF' || e.departing)
    return err({ code: 'NOT_STAFF', employeeId: assigneeId });
  if (floorOfEmployee(ctx, e) !== floorId) {
    return err({ code: 'FLOOR_MISMATCH', entityId: assigneeId });
  }
  return ok(undefined);
}

export function createTask(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'CreateTask' }>,
): Handled {
  const { state } = ctx;
  const project = state.projects[cmd.projectId];
  if (!project) return err({ code: 'UNKNOWN_PROJECT', projectId: cmd.projectId });
  if (!validText(cmd.title)) return err({ code: 'INVALID_NAME', field: 'title' });
  const assignee = checkAssignee(ctx, cmd.assigneeId, project.floorId);
  if (!assignee.ok) return assignee;
  const effort = cmd.effortMinutes ?? 120;
  if (!Number.isInteger(effort) || effort < 1 || effort > 60 * 40) {
    return err({ code: 'INVALID_FIELD', field: 'effortMinutes' });
  }
  for (const dep of cmd.dependsOn ?? []) {
    const other = state.tasks[dep];
    if (!other) return err({ code: 'UNKNOWN_TASK', taskId: dep });
    if (state.projects[other.projectId]?.floorId !== project.floorId) {
      return err({ code: 'FLOOR_MISMATCH', entityId: dep });
    }
  }
  const discipline: Discipline =
    cmd.discipline ??
    (cmd.assigneeId ? disciplineOf((state.employees[cmd.assigneeId] as Employee).role) : null) ??
    'ENGINEERING';

  const id = ctx.nextId('task');
  const status: TaskStatus = cmd.backlog ? 'BACKLOG' : 'TODO';
  state.tasks[id] = {
    id,
    projectId: project.id,
    title: cmd.title.trim(),
    description: cmd.description?.trim() ?? '',
    discipline,
    assigneeId: cmd.assigneeId,
    priority: cmd.priority,
    status,
    dependsOn: [...(cmd.dependsOn ?? [])],
    createdAtMinute: state.clock.minute,
    dueMinute: cmd.dueMinute ?? null,
    acceptanceCriteria: [...(cmd.acceptanceCriteria ?? [])],
    effortMinutes: effort,
    progressMinutes: 0,
    needsDirectorApproval: cmd.needsDirectorApproval ?? false,
    reviewStartedAt: null,
    history: [{ minute: state.clock.minute, from: null, to: status, note: 'criada' }],
  };
  ctx.emit('TaskCreated', id, {
    title: cmd.title.trim(),
    projectId: project.id,
    priority: cmd.priority,
    assigneeId: cmd.assigneeId,
  });
  return ok(undefined);
}

export function assignTask(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'AssignTask' }>,
): Handled {
  const task = ctx.state.tasks[cmd.taskId];
  if (!task) return err({ code: 'UNKNOWN_TASK', taskId: cmd.taskId });
  if (!isOpenTask(task))
    return err({ code: 'INVALID_TASK_TRANSITION', from: task.status, to: task.status });
  const floorId = ctx.state.projects[task.projectId]?.floorId ?? 'floor.1';
  const assignee = checkAssignee(ctx, cmd.assigneeId, floorId);
  if (!assignee.ok) return assignee;
  if (task.assigneeId === cmd.assigneeId) return err({ code: 'NO_CHANGE' });
  assignTaskTo(ctx, task, cmd.assigneeId, 'ordem do diretor');
  return ok(undefined);
}

export function changeTaskStatus(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'ChangeTaskStatus' }>,
): Handled {
  const task = ctx.state.tasks[cmd.taskId];
  if (!task) return err({ code: 'UNKNOWN_TASK', taskId: cmd.taskId });
  return transitionTask(ctx, task, cmd.to, cmd.note?.trim() || 'ordem do diretor');
}

export function approveTask(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'ApproveTask' }>,
): Handled {
  const task = ctx.state.tasks[cmd.taskId];
  if (!task) return err({ code: 'UNKNOWN_TASK', taskId: cmd.taskId });
  if (task.status !== 'IN_REVIEW') {
    return err({ code: 'INVALID_TASK_TRANSITION', from: task.status, to: 'DONE' });
  }
  return transitionTask(ctx, task, 'DONE', 'aprovada pelo diretor');
}

export function requestTaskChanges(
  ctx: EngineContext,
  cmd: Extract<Command, { type: 'RequestTaskChanges' }>,
): Handled {
  const task = ctx.state.tasks[cmd.taskId];
  if (!task) return err({ code: 'UNKNOWN_TASK', taskId: cmd.taskId });
  if (task.status !== 'IN_REVIEW') {
    return err({ code: 'INVALID_TASK_TRANSITION', from: task.status, to: 'IN_PROGRESS' });
  }
  // Rework: a quarter of the original effort.
  const r = transitionTask(ctx, task, 'IN_PROGRESS', cmd.note.trim() || 'ajustes pedidos');
  if (r.ok) {
    task.progressMinutes = Math.max(0, task.effortMinutes - Math.ceil(task.effortMinutes / 4));
    if (task.assigneeId) {
      const a = ctx.state.employees[task.assigneeId];
      if (a && a.currentTaskId === null) a.currentTaskId = task.id;
    }
  }
  return r;
}

/** Next task an employee should work on: own TODO tasks by priority, due date, age. */
export function nextTaskFor(ctx: EngineContext, employeeId: string): Task | null {
  let best: Task | null = null;
  for (const t of Object.values(ctx.state.tasks)) {
    if (t.assigneeId !== employeeId || t.status !== 'TODO') continue;
    if (!dependenciesDone(ctx, t)) continue;
    if (!best || compareTasks(t, best) < 0) best = t;
  }
  return best;
}

export function compareTasks(a: Task, b: Task): number {
  return (
    PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority] ||
    (a.dueMinute ?? Number.MAX_SAFE_INTEGER) - (b.dueMinute ?? Number.MAX_SAFE_INTEGER) ||
    a.createdAtMinute - b.createdAtMinute ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

export function dependenciesDone(ctx: EngineContext, task: Task): boolean {
  return task.dependsOn.every((d) => {
    const dep = ctx.state.tasks[d];
    return !dep || dep.status === 'DONE' || dep.status === 'CANCELLED';
  });
}

/** Open tasks of someone leaving go back to the pool. */
export function releaseTasksOf(
  ctx: EngineContext,
  employeeId: string,
  reason = 'responsável saiu da empresa',
  keepFloor: FloorId | null = null,
): void {
  for (const t of Object.values(ctx.state.tasks)) {
    if (t.assigneeId !== employeeId || !isOpenTask(t)) continue;
    if (keepFloor !== null && ctx.state.projects[t.projectId]?.floorId === keepFloor) continue;
    assignTaskTo(ctx, t, null, reason);
  }
}
