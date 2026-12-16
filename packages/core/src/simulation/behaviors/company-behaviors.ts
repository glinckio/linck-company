import { changeEmployeeStatus } from '../../application/commands/employee-status.service.ts';
import { removeEmployee } from '../../application/services/presence.service.ts';
import { applyRoutineIntent, currentIntent } from '../../application/services/routine.service.ts';
import {
  assignTaskTo,
  compareTasks,
  dependenciesDone,
  floorOfEmployee,
  nextTaskFor,
  transitionTask,
} from '../../application/services/work.service.ts';
import { type Employee, type EmployeeStatus, isAgent } from '../../domain/employees/employee.ts';
import { canTransition } from '../../domain/employees/employee-status.ts';
import { isWorkday } from '../../domain/employees/routine.ts';
import { isActiveMeeting } from '../../domain/meetings/meeting.ts';
import {
  type Discipline,
  disciplineOf,
  isOpenTask,
  type Task,
  type TaskPriority,
} from '../../domain/work/work.ts';
import { absoluteMinute, MINUTES_PER_DAY, simCalendar } from '../clock/sim-time.ts';
import type { Behavior, EngineContext } from '../engine/engine-context.ts';

/** Removes people who left for good once they are outside the building. */
export function presenceBehavior(): Behavior {
  return {
    name: 'presence',
    tick(ctx) {
      for (const e of Object.values(ctx.state.employees)) {
        if (e.departing && !e.movement && e.location.roomId === null) removeEmployee(ctx, e);
      }
    },
  };
}

/**
 * Daily routine, edge-triggered: when the scheduled activity changes (arrive, coffee,
 * lunch, leave) the employee is sent there. Director orders last until the next change;
 * people in a meeting follow the routine only after it ends.
 */
export function routineBehavior(): Behavior {
  return {
    name: 'routine',
    tick(ctx) {
      for (const e of Object.values(ctx.state.employees)) {
        if (!e.routine || e.employment !== 'STAFF' || e.departing) continue;
        const intent = currentIntent(ctx, e);
        if (intent === e.routineIntent) continue;
        e.routineIntent = intent;
        if (e.meetingId) continue;
        applyRoutineIntent(ctx, e, intent);
      }
    },
  };
}

const REVIEW_MINUTES = 30;
const MAX_OPEN_PER_PERSON = 2;
const OPEN_PER_DISCIPLINE = 1;
const MAX_CLOSED_TASKS = 150;

function atOwnDesk(ctx: EngineContext, e: Employee): boolean {
  if (e.movement || !e.workstationId) return false;
  return ctx.layout.workstations.get(e.workstationId)?.seatSlotId === e.location.slotId;
}

function setStatus(ctx: EngineContext, e: Employee, to: EmployeeStatus, reason: string): void {
  if (e.status !== to && canTransition(e.status, to)) changeEmployeeStatus(ctx, e.id, to, reason);
}

/**
 * Simulated work: people at their desk pick their next task, make progress every minute
 * and hand it over for review. Managers review; freelance deliverables wait for the
 * director. Every 5 minutes: unblock, review, distribute and refill the backlog.
 */
export function workBehavior(): Behavior {
  return {
    name: 'work',
    tick(ctx) {
      const { state } = ctx;
      const employees = Object.values(state.employees).sort((a, b) => (a.id < b.id ? -1 : 1));
      for (const e of employees) {
        if (e.employment !== 'STAFF' || e.departing || e.meetingId) continue;
        if (!atOwnDesk(ctx, e)) continue;
        workOneMinute(ctx, e);
      }
      if (state.clock.minute % 5 === 0) maintainTasks(ctx);
    },
  };
}

function workOneMinute(ctx: EngineContext, e: Employee): void {
  const { state } = ctx;
  let task = e.currentTaskId ? state.tasks[e.currentTaskId] : undefined;
  if (task && (task.status !== 'IN_PROGRESS' || task.assigneeId !== e.id)) {
    e.currentTaskId = null;
    task = undefined;
  }
  if (isAgent(e)) {
    // Real AI agents: the simulation never starts or progresses their tasks (ADR-0014); they
    // work only while the runner reports real work (stage 4).
    const activity = e.agent?.activity;
    if (activity) setStatus(ctx, e, 'WORKING', activity.summary);
    else setStatus(ctx, e, 'AVAILABLE', 'agente aguardando tarefa');
    return;
  }
  if (!task) {
    const resumed = Object.values(state.tasks).find(
      (t) => t.assigneeId === e.id && t.status === 'IN_PROGRESS',
    );
    if (resumed) task = resumed;
    else {
      const next = nextTaskFor(ctx, e.id);
      if (next && transitionTask(ctx, next, 'IN_PROGRESS', 'iniciada').ok) task = next;
    }
    if (task) e.currentTaskId = task.id;
  }
  if (!task) {
    // Roles without project tasks keep their own routine work at the desk.
    if (disciplineOf(e.role) === null) setStatus(ctx, e, 'WORKING', 'rotina do cargo');
    else setStatus(ctx, e, 'AVAILABLE', 'sem tarefas');
    return;
  }
  task.progressMinutes += 1;
  if (task.progressMinutes >= task.effortMinutes) {
    transitionTask(ctx, task, 'IN_REVIEW', 'pronta para revisão');
    e.currentTaskId = null;
    setStatus(ctx, e, 'AVAILABLE', `entregou: ${task.title}`);
    return;
  }
  const deep = task.priority === 'HIGH' || task.priority === 'URGENT';
  setStatus(ctx, e, deep ? 'FOCUSED' : 'WORKING', `tarefa: ${task.title}`);
}

function maintainTasks(ctx: EngineContext): void {
  const { state } = ctx;
  const now = state.clock.minute;
  const tasks = Object.values(state.tasks).sort(compareTasks);

  for (const t of tasks) {
    if (t.status === 'TODO' && t.assigneeId && !dependenciesDone(ctx, t)) {
      transitionTask(ctx, t, 'BLOCKED', 'aguardando dependência');
    } else if (t.status === 'BLOCKED' && dependenciesDone(ctx, t)) {
      transitionTask(ctx, t, 'TODO', 'dependências concluídas');
    } else if (
      t.status === 'IN_REVIEW' &&
      !t.needsDirectorApproval &&
      t.reviewStartedAt !== null &&
      now - t.reviewStartedAt >= REVIEW_MINUTES
    ) {
      const assignee = t.assigneeId ? state.employees[t.assigneeId] : undefined;
      const reviewer = assignee?.managerId ? state.employees[assignee.managerId] : undefined;
      transitionTask(ctx, t, 'DONE', `revisada por ${reviewer?.name ?? 'gestão'}`);
    }
  }

  distributeTasks(ctx, tasks);
  if (isWorkingHours(ctx)) refillBacklog(ctx);
  pruneHistory(ctx);
}

function isWorkingHours(ctx: EngineContext): boolean {
  const cal = simCalendar(ctx.state.startDate, ctx.state.clock.minute);
  return isWorkday(cal.weekday) && cal.hour >= 8 && cal.hour < 17;
}

/** Gives unassigned TODO tasks to present people of the right discipline with spare room. */
function distributeTasks(ctx: EngineContext, sorted: readonly Task[]): void {
  const { state } = ctx;
  const load = new Map<string, number>();
  for (const t of sorted) {
    if (t.assigneeId && (t.status === 'TODO' || t.status === 'IN_PROGRESS')) {
      load.set(t.assigneeId, (load.get(t.assigneeId) ?? 0) + 1);
    }
  }
  const people = Object.values(state.employees)
    .filter(
      (e) =>
        e.employment === 'STAFF' &&
        !e.departing &&
        e.location.roomId !== null &&
        e.status !== 'OFFLINE' &&
        !isAgent(e) &&
        disciplineOf(e.role) !== null,
    )
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const t of sorted) {
    if (t.status !== 'TODO' || t.assigneeId) continue;
    let best: Employee | null = null;
    const floorId = state.projects[t.projectId]?.floorId ?? 'floor.1';
    for (const e of people) {
      if (disciplineOf(e.role) !== t.discipline) continue;
      if (floorOfEmployee(ctx, e) !== floorId) continue;
      const l = load.get(e.id) ?? 0;
      if (l >= MAX_OPEN_PER_PERSON) continue;
      if (!best || l < (load.get(best.id) ?? 0)) best = e;
    }
    if (!best) continue;
    assignTaskTo(ctx, t, best.id, 'distribuída pela liderança');
    load.set(best.id, (load.get(best.id) ?? 0) + 1);
  }
}

const TEMPLATES: { readonly [D in Discipline]: readonly string[] } = {
  ENGINEERING: [
    'Implementar tela de login',
    'Criar endpoint de pedidos',
    'Corrigir bug no checkout',
    'Configurar pipeline de deploy',
    'Refatorar módulo de pagamentos',
    'Integrar API de frete',
    'Otimizar consultas do relatório',
    'Adicionar testes ao carrinho',
    'Implementar notificações por e-mail',
    'Criar painel administrativo',
  ],
  QUALITY: [
    'Testar fluxo de cadastro',
    'Automatizar testes do checkout',
    'Validar responsividade no mobile',
    'Revisar casos de teste da sprint',
    'Testar regressão da versão',
  ],
  DESIGN: [
    'Desenhar wireframe da home',
    'Protótipo do fluxo de pedido',
    'Revisar contraste e acessibilidade',
    'Atualizar componentes do design system',
    'Criar tela de perfil',
  ],
  PRODUCT: [
    'Refinar histórias da próxima sprint',
    'Escrever critérios de aceite do checkout',
    'Priorizar backlog com o cliente',
    'Mapear jornada do usuário',
    'Preparar demonstração para o cliente',
  ],
};

const PRIORITIES: readonly TaskPriority[] = ['LOW', 'MEDIUM', 'MEDIUM', 'MEDIUM', 'HIGH', 'URGENT'];

/** Keeps a small fictional backlog per active project and discipline the team can do. */
function refillBacklog(ctx: EngineContext): void {
  const { state } = ctx;
  const staffed = new Set<Discipline>();
  for (const e of Object.values(state.employees)) {
    const d = e.employment === 'STAFF' && !e.departing && !isAgent(e) ? disciplineOf(e.role) : null;
    if (d) staffed.add(d);
  }
  const projects = Object.values(state.projects)
    .filter((p) => p.status === 'ACTIVE')
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const p of projects) {
    for (const d of ['ENGINEERING', 'QUALITY', 'DESIGN', 'PRODUCT'] as const) {
      if (!staffed.has(d)) continue;
      const open = Object.values(state.tasks).filter(
        (t) =>
          t.projectId === p.id &&
          t.discipline === d &&
          (t.status === 'TODO' || t.status === 'BACKLOG'),
      ).length;
      if (open >= OPEN_PER_DISCIPLINE) continue;
      createFictionalTask(ctx, p.id, p.kind === 'FREELANCE', d);
    }
  }
}

export function createFictionalTask(
  ctx: EngineContext,
  projectId: string,
  freelance: boolean,
  discipline: Discipline,
  assigneeId: string | null = null,
): Task {
  const { state, random } = ctx;
  const id = ctx.nextId('task');
  const title = random.pick(TEMPLATES[discipline]);
  const now = state.clock.minute;
  const task: Task = {
    id,
    projectId,
    title,
    description: 'Tarefa fictícia gerada pela simulação.',
    discipline,
    assigneeId,
    priority: random.pick(PRIORITIES),
    status: 'TODO',
    dependsOn: [],
    createdAtMinute: now,
    dueMinute: absoluteMinute(state.startDate, simCalendar(state.startDate, now).day + 2, 17 * 60),
    acceptanceCriteria: ['Critérios revisados pela liderança', 'Sem regressões'],
    effortMinutes: 60 + random.int(7) * 30,
    progressMinutes: 0,
    needsDirectorApproval: freelance && random.chance(0.25),
    reviewStartedAt: null,
    history: [{ minute: now, from: null, to: 'TODO', note: 'gerada pela simulação' }],
  };
  state.tasks[id] = task;
  ctx.emit('TaskCreated', id, { title, projectId, priority: task.priority, assigneeId });
  return task;
}

/** Bounded state: forget old closed tasks, meetings and agenda items. */
function pruneHistory(ctx: EngineContext): void {
  const { state } = ctx;
  const closed = Object.values(state.tasks)
    .filter((t) => !isOpenTask(t))
    .sort((a, b) => a.createdAtMinute - b.createdAtMinute || (a.id < b.id ? -1 : 1));
  if (closed.length > MAX_CLOSED_TASKS) {
    const referenced = new Set(
      Object.values(state.tasks)
        .filter(isOpenTask)
        .flatMap((t) => t.dependsOn),
    );
    for (const t of closed.slice(0, closed.length - MAX_CLOSED_TASKS)) {
      if (!referenced.has(t.id)) delete state.tasks[t.id];
    }
  }
  const horizon = state.clock.minute - 3 * MINUTES_PER_DAY;
  for (const m of Object.values(state.meetings)) {
    if (!isActiveMeeting(m) && m.startMinute + m.durationMinutes < horizon) {
      delete state.meetings[m.id];
    }
  }
  for (const a of Object.values(state.agenda)) {
    if (a.status !== 'PLANNED' && a.startMinute + a.durationMinutes < horizon) {
      delete state.agenda[a.id];
    }
  }
  for (const t of Object.values(state.directorTasks)) {
    if (t.status !== 'TODO' && (t.completedAtMinute ?? 0) < horizon)
      delete state.directorTasks[t.id];
  }
}

/**
 * The executive assistant (simulated): prepares the director's daily briefing when the
 * day starts and reminds the director 10 minutes before each commitment.
 */
export function assistantBehavior(): Behavior {
  return {
    name: 'assistant',
    tick(ctx) {
      const { state } = ctx;
      const now = state.clock.minute;
      const cal = simCalendar(state.startDate, now);
      const assistant = Object.values(state.employees).find(
        (e) =>
          e.role === 'EXECUTIVE_ASSISTANT' &&
          e.employment === 'STAFF' &&
          !e.departing &&
          e.location.roomId !== null,
      );
      if (
        state.briefingDay !== cal.day &&
        isWorkday(cal.weekday) &&
        cal.hour * 60 + cal.minute >= 8 * 60 + 5 &&
        (assistant || cal.hour >= 9)
      ) {
        state.briefingDay = cal.day;
        const dayStart = absoluteMinute(state.startDate, cal.day, 0);
        const dayEnd = dayStart + MINUTES_PER_DAY;
        const today = (m: number) => m >= dayStart && m < dayEnd;
        ctx.emit('DailyBriefingPrepared', assistant?.id ?? 'assistant', {
          day: cal.day,
          agendaItems: Object.values(state.agenda).filter(
            (a) => a.status === 'PLANNED' && today(a.startMinute),
          ).length,
          meetings: Object.values(state.meetings).filter(
            (m) => isActiveMeeting(m) && today(m.startMinute),
          ).length,
          directorTasksOpen: Object.values(state.directorTasks).filter((t) => t.status === 'TODO')
            .length,
          approvalsPending:
            Object.values(state.tasks).filter(
              (t) => t.status === 'IN_REVIEW' && t.needsDirectorApproval,
            ).length +
            Object.values(state.candidates).filter((c) => c.status === 'INTERVIEWED').length,
          overdueTasks: Object.values(state.tasks).filter(
            (t) => isOpenTask(t) && t.dueMinute !== null && t.dueMinute < now,
          ).length,
        });
      }
      for (const item of Object.values(state.agenda)) {
        if (item.status !== 'PLANNED' || item.remindedAtMinute !== null) continue;
        if (now < item.startMinute - 10 || now > item.startMinute) continue;
        item.remindedAtMinute = now;
        ctx.emit('DirectorReminder', item.id, {
          title: item.title,
          startMinute: item.startMinute,
          assistantId: assistant?.id ?? null,
        });
      }
    },
  };
}
