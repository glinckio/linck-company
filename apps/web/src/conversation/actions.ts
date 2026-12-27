import {
  type DeepReadonly,
  type Project,
  ROLES,
  type Role,
  SENIORITIES,
  type Seniority,
} from '@empresa/core';
import { useSimStore } from '../bridge/sim-store.ts';
import { simulationHost } from '../bridge/simulation-host.ts';
import {
  addEntry,
  addExpected,
  addNote,
  deleteBalance,
  deleteEntry,
  deleteRecurring,
  dropExpected,
  expectedInput,
  localToday,
  removeNote,
  removeUsual,
  setUsual,
  updateEntry,
  updateExpected,
  updateRecurring,
} from '../runner/finance.ts';
import { actOnFlow, actOnPlan, startProjectPlan, startTeamFlow } from '../runner/flows-store.ts';
import {
  type CallAction,
  createRepository,
  type ExpectedItem,
  type FinanceEntry,
  RunnerError,
} from '../runner/runner-api.ts';
import { runnerAuth } from '../runner/runner-store.ts';
import { teamFor } from '../runner/team-flow.ts';
import { describeError } from '../ui/shared/ui.tsx';
import { ROLE_LABEL, SENIORITY_LABEL } from '../ui/theme/labels.ts';

/**
 * What an agent did or asks to do during a call (ADR-0021, ADR-0022), shown in the transcript.
 * The accountant's changes happen on the runner (finance book). The recruiter's positions and
 * the project manager's projects and tasks are carried out here as soon as the answer arrives;
 * a new repository and a plan wait for the director's "Confirmar". Each done thing has an undo.
 */
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const money = (cents: number) => brl.format(cents / 100);
const day = (iso: string) => iso.split('-').reverse().join('/');
const usd = (n: number) => `US$ ${n.toFixed(2).replace('.', ',')}`;
const NO_RUNNER = 'Conecte o runner na Contabilidade (Marcos, 1º andar).';

const entryText = (e: FinanceEntry) =>
  `${money(e.amountCents)} · ${e.description || e.category} (${day(e.date)})`;

const expectedText = (x: ExpectedItem) =>
  `${money(x.amountCents)} · ${x.description || x.category} (${x.date ? day(x.date) : 'sem data'})`;

export function describeAction(a: CallAction): string {
  switch (a.kind) {
    case 'expected_added':
      return `${a.item.kind === 'INCOME' ? 'Entrada prevista' : 'Gasto previsto'}: ${expectedText(a.item)}`;
    case 'expected_changed':
      return `Previsto mudou: ${expectedText(a.before)} → ${expectedText(a.item)}`;
    case 'expected_confirmed':
      return `${a.entry.kind === 'INCOME' ? 'Entrou' : 'Gasto confirmado'}: ${entryText(a.entry)}${a.entry.amountCents === a.item.amountCents ? '' : ` — previsto era ${money(a.item.amountCents)}`}`;
    case 'expected_dropped':
      return `Previsto cancelado: ${expectedText(a.item)}`;
    case 'usual_set':
      return `Gasto de costume: ${a.item.name}, ${money(a.item.monthlyCents)} por mês${a.before ? ` (antes ${money(a.before.monthlyCents)})` : ''}`;
    case 'usual_removed':
      return `Costume removido: ${a.item.name}, ${money(a.item.monthlyCents)} por mês`;
    case 'note_added':
      return `Vai lembrar: ${a.note.text}`;
    case 'note_removed':
      return `Esqueceu: ${a.note.text}`;
    case 'balance_set':
      return `Saldo em conta anotado: ${money(a.balance.amountCents)} (${day(a.balance.date)})`;
    case 'entry_added':
      return `${a.entry.kind === 'INCOME' ? 'Receita' : 'Gasto'} ${a.entry.date > localToday() ? 'planejado' : 'lançado'}: ${money(a.entry.amountCents)} · ${a.entry.category}${a.entry.description ? ` · ${a.entry.description}` : ''} (${day(a.entry.date)})`;
    case 'entry_removed':
      return `Lançamento apagado: ${money(a.entry.amountCents)} · ${a.entry.category} (${day(a.entry.date)})`;
    case 'entry_changed':
      return `Lançamento corrigido: ${entryText(a.before)} → ${entryText(a.entry)}`;
    case 'recurring_changed':
      return a.item.active
        ? `Recorrente mudou: ${a.item.name}, ${money(a.item.amountCents)} todo dia ${a.item.dayOfMonth} (antes ${money(a.before.amountCents)}, dia ${a.before.dayOfMonth})`
        : `Recorrente encerrado: ${a.item.name}, ${money(a.item.amountCents)}`;
    case 'recurring_added':
      return `Recorrente criado: ${a.item.name}, ${money(a.item.amountCents)} todo dia ${a.item.dayOfMonth}`;
    case 'position_requested':
      return `Vaga pedida: ${a.role}`;
    case 'position_opened':
      return `Vaga aberta: ${a.title}. O RH entrevista e contrata sozinho.`;
    case 'project_requested':
      return `Projeto pedido: ${a.name}`;
    case 'project_opened':
      return `Projeto aberto no 1º andar: ${a.name}${a.repository ? ` (${a.repository})` : ' — sem repositório ainda'}. A equipe de IA cuida dele.`;
    case 'repo_requested':
      return `Criar repositório privado "${a.repoName}" no seu GitHub para o projeto ${a.projectName}${a.client ? ` (cliente ${a.client})` : ''}?`;
    case 'repo_created':
      return `Repositório ${a.repository} criado e projeto ${a.name} aberto.`;
    case 'task_requested':
      return `Tarefa pedida: ${a.title} (${a.project})`;
    case 'task_started':
      return `Tarefa para a equipe: "${a.title}" em ${a.project}. Acompanhe na sala Desenvolvimento.`;
    case 'plan_requested':
      return `Começar plano em ${a.project}: "${a.goal.slice(0, 160)}" — limite ${usd(a.budgetUsd)}?`;
    case 'plan_started':
      return `Plano pedido ao PO em ${a.project}. Você aprova as etapas na sala Desenvolvimento.`;
    case 'code_answered':
      return `Leu o código de ${a.repository}: "${a.question.slice(0, 120)}"`;
    case 'study_started':
      return `Estudando ${a.repository} em segundo plano; o que aprender vai para a base de conhecimento.`;
    case 'rejected':
      return `Não feito: ${a.reason}`;
  }
}

const UNDO: Partial<Record<CallAction['kind'], string>> = {
  expected_added: 'Desfazer',
  expected_changed: 'Desfazer',
  expected_confirmed: 'Desfazer',
  expected_dropped: 'Desfazer',
  usual_set: 'Desfazer',
  usual_removed: 'Desfazer',
  note_added: 'Desfazer',
  note_removed: 'Desfazer',
  balance_set: 'Desfazer',
  entry_added: 'Desfazer',
  entry_removed: 'Desfazer',
  entry_changed: 'Desfazer',
  recurring_added: 'Desfazer',
  recurring_changed: 'Desfazer',
  position_opened: 'Fechar vaga',
  project_opened: 'Encerrar projeto',
  repo_created: 'Encerrar projeto',
  task_started: 'Cancelar tarefa',
  plan_started: 'Cancelar plano',
};

export const canUndo = (a: CallAction) => Object.hasOwn(UNDO, a.kind);
export const undoLabel = (a: CallAction) => UNDO[a.kind] ?? 'Desfazer';
/** Text shown after the undo. */
export const undoneLabel = (a: CallAction) =>
  a.kind === 'project_opened' || a.kind === 'repo_created'
    ? 'Encerrado'
    : a.kind === 'position_opened'
      ? 'Vaga fechada'
      : a.kind === 'task_started' || a.kind === 'plan_started'
        ? 'Cancelado'
        : 'Desfeito';

/** Actions that wait for the director's "Confirmar". */
export const needsConfirm = (a: CallAction) =>
  a.kind === 'repo_requested' || a.kind === 'plan_requested';

const sameName = (a: string, b: string) =>
  a.toLocaleLowerCase('pt-BR').trim() === b.toLocaleLowerCase('pt-BR').trim();

function floorProject(name: string): DeepReadonly<Project> | undefined {
  return useSimStore
    .getState()
    .projects.find((p) => p.floorId === 'floor.1' && p.status !== 'DONE' && sameName(p.name, name));
}

function openProject(p: {
  name: string;
  client: string | null;
  repository: string | null;
  description: string;
}): { projectId: string } | { error: string } {
  if (floorProject(p.name)) return { error: `o projeto ${p.name} já existe` };
  const r = simulationHost.dispatch({
    type: 'CreateProject',
    name: p.name,
    client: p.client,
    kind: p.client ? 'FREELANCE' : 'INTERNAL',
    floorId: 'floor.1',
    ...(p.description ? { description: p.description } : {}),
    ...(p.repository ? { repository: p.repository } : {}),
  });
  if (!r.ok) return { error: describeError(r.error) };
  const created = r.value.find((e) => e.type === 'ProjectCreated');
  return created ? { projectId: created.entityId } : { error: 'projeto não criado' };
}

const DEPARTMENT_OF: Partial<Record<Role, string>> = {
  UI_DESIGNER: 'DESIGN',
  UX_DESIGNER: 'DESIGN',
  PRODUCT_DESIGNER: 'DESIGN',
  DESIGN_REVIEWER: 'DESIGN',
  PRODUCT_OWNER: 'PRODUCT',
  PRODUCT_MANAGER: 'PRODUCT',
  BUSINESS_ANALYST: 'PRODUCT',
  PROJECT_MANAGER: 'PRODUCT',
  QA_ENGINEER: 'QUALITY',
  TEST_AUTOMATION_ENGINEER: 'QUALITY',
  RECRUITER: 'PEOPLE',
  ACCOUNTANT: 'FINANCE',
};

function openPosition(
  a: Extract<CallAction, { kind: 'position_requested' }>,
  recruiterId: string,
): CallAction {
  const role = a.role as Role;
  if (!ROLES.includes(role) || role === 'EXECUTIVE_ASSISTANT') {
    return { kind: 'rejected', reason: `cargo desconhecido: ${a.role}` };
  }
  const seniority = (SENIORITIES as readonly string[]).includes(a.seniority)
    ? (a.seniority as Seniority)
    : 'MID';
  const { departments } = useSimStore.getState();
  const kind = DEPARTMENT_OF[role] ?? 'ENGINEERING';
  const dept =
    departments.find((d) => d.kind === kind) ??
    (kind === 'DESIGN' ? departments.find((d) => d.kind === 'PRODUCT') : undefined) ??
    departments.find((d) => d.kind === 'ENGINEERING');
  if (!dept) return { kind: 'rejected', reason: 'sem departamento para a vaga' };
  const title = `${ROLE_LABEL[role]} ${SENIORITY_LABEL[seniority]}`;
  const r = simulationHost.dispatch({
    type: 'OpenJobPosition',
    title,
    role,
    departmentId: dept.id,
    seniority,
    skills: a.skills,
    recruiterId,
  });
  if (!r.ok) return { kind: 'rejected', reason: describeError(r.error) };
  const opened = r.value.find((e) => e.type === 'JobPositionOpened');
  return opened
    ? { kind: 'position_opened', positionId: opened.entityId, title }
    : { kind: 'rejected', reason: 'vaga não aberta' };
}

/** The 1st floor's team and the project's repository, or why a task/plan cannot start. */
function teamWork(projectName: string) {
  const project = floorProject(projectName);
  if (!project) return { error: `não achei o projeto ${projectName}` } as const;
  if (!project.repository) {
    return { error: `o projeto ${project.name} ainda não tem repositório` } as const;
  }
  const team = teamFor(useSimStore.getState().employees, 'floor.1');
  if ('missing' in team) {
    return {
      error: `falta agente na equipe: ${team.missing.map((r) => ROLE_LABEL[r]).join(', ')}`,
    } as const;
  }
  return {
    base: {
      floorId: 'floor.1' as const,
      repository: project.repository,
      projectId: project.id,
      projectName: project.name,
      team: team.team,
    },
  } as const;
}

/**
 * Carries out what the browser does at once (open a position or project, start a task).
 * `employeeId` = who is on the call. Other actions pass through untouched.
 */
export async function settleAction(a: CallAction, employeeId: string): Promise<CallAction> {
  switch (a.kind) {
    case 'position_requested':
      return openPosition(a, employeeId);
    case 'project_requested': {
      const r = openProject(a);
      return 'error' in r
        ? { kind: 'rejected', reason: r.error }
        : {
            kind: 'project_opened',
            projectId: r.projectId,
            name: a.name,
            repository: a.repository,
          };
    }
    case 'task_requested': {
      const work = teamWork(a.project);
      if ('error' in work) return { kind: 'rejected', reason: work.error };
      const flow = await startTeamFlow({
        ...work.base,
        title: a.title,
        description: a.description,
      });
      return typeof flow === 'string'
        ? { kind: 'rejected', reason: flow }
        : { kind: 'task_started', flowId: flow.id, project: work.base.projectName, title: a.title };
    }
    default:
      return a;
  }
}

/** "Confirmar" of a new repository or a plan. Returns the done action, or an error. */
export async function confirmAction(a: CallAction): Promise<CallAction | string> {
  if (a.kind === 'repo_requested') {
    if (floorProject(a.projectName)) return `o projeto ${a.projectName} já existe`;
    const auth = runnerAuth();
    if (!auth) return NO_RUNNER;
    let repository: string;
    try {
      repository = (
        await createRepository(auth.url, auth.token, {
          floorId: 'floor.1',
          name: a.repoName,
          description: a.description,
          private: true,
        })
      ).fullName;
    } catch (e) {
      return e instanceof RunnerError ? e.message : 'Não consegui criar o repositório.';
    }
    const r = openProject({
      name: a.projectName,
      client: a.client,
      repository,
      description: a.description,
    });
    if ('error' in r) return `repositório ${repository} criado, mas o projeto não: ${r.error}`;
    return { kind: 'repo_created', projectId: r.projectId, name: a.projectName, repository };
  }
  if (a.kind === 'plan_requested') {
    const work = teamWork(a.project);
    if ('error' in work) return work.error;
    const plan = await startProjectPlan({ ...work.base, goal: a.goal, budgetUsd: a.budgetUsd });
    return typeof plan === 'string'
      ? plan
      : { kind: 'plan_started', planId: plan.id, project: work.base.projectName, goal: a.goal };
  }
  return 'nada para confirmar';
}

/** Reverts one action. Returns an error message, or null. */
export async function undoAction(a: CallAction): Promise<string | null> {
  switch (a.kind) {
    case 'expected_added':
      return dropExpected(a.item.id);
    case 'expected_changed':
      return updateExpected(a.item.id, expectedInput(a.before));
    case 'expected_confirmed':
      return (await deleteEntry(a.entry.id)) ?? addExpected(expectedInput(a.item));
    case 'expected_dropped':
      return addExpected(expectedInput(a.item));
    case 'usual_set':
      return a.before ? setUsual(a.before, a.item.id) : removeUsual(a.item.id);
    case 'usual_removed':
      return setUsual(a.item);
    case 'note_added':
      return removeNote(a.note.id);
    case 'note_removed':
      return addNote(a.note.text);
    case 'balance_set':
      return deleteBalance(a.balance.id);
    case 'entry_added':
      return deleteEntry(a.entry.id);
    case 'entry_removed': {
      const { date, kind, amountCents, category, description } = a.entry;
      return addEntry({ date, kind, amount: amountCents / 100, category, description });
    }
    case 'recurring_added':
      for (const id of a.entryIds ?? []) {
        const error = await deleteEntry(id);
        if (error) return error;
      }
      return deleteRecurring(a.item.id);
    case 'entry_changed': {
      const { id, date, kind, amountCents, category, description } = a.before;
      return updateEntry(id, { date, kind, amount: amountCents / 100, category, description });
    }
    case 'recurring_changed': {
      const { id, name, kind, amountCents, category, dayOfMonth, active, startMonth } = a.before;
      const amount = amountCents / 100;
      return updateRecurring(id, {
        name,
        kind,
        amount,
        category,
        dayOfMonth,
        active,
        startMonth,
      });
    }
    case 'position_opened': {
      const r = simulationHost.dispatch({ type: 'CloseJobPosition', positionId: a.positionId });
      return Promise.resolve(r.ok ? null : describeError(r.error));
    }
    case 'project_opened':
    case 'repo_created': {
      // The repository stays on GitHub: only the project is closed.
      const r = simulationHost.dispatch({
        type: 'SetProjectStatus',
        projectId: a.projectId,
        status: 'DONE',
      });
      return Promise.resolve(r.ok ? null : describeError(r.error));
    }
    case 'task_started':
      return actOnFlow(a.flowId, 'cancel');
    case 'plan_started':
      return actOnPlan(a.planId, { action: 'cancel' });
    default:
      return Promise.resolve(null);
  }
}
