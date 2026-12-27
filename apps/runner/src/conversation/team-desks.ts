import type { FlowStore } from '../flow/store.ts';
import type { Flow } from '../flow/types.ts';
import type { RepositoryLister, RepositorySummary } from '../github-api.ts';
import type { KnowledgeBase } from '../knowledge/base.ts';
import type { ProjectScholar } from '../knowledge/scholar.ts';
import type { PlanStore } from '../plan/store.ts';
import type { Plan } from '../plan/types.ts';
import {
  asRecord,
  MAX_ACTIONS,
  oneLine,
  REPO_NAME,
  type TurnAction,
  type TurnDesk,
  validRepository,
} from './desk.ts';
import type { TurnRequest } from './validate.ts';

/**
 * The 1st floor's people desks (ADR-0021, ADR-0022). The project manager answers for every
 * project: he reads what the team is doing (flows and plans live on the runner) and what the
 * knowledge base learned, reads code, opens projects, repositories, tasks and plans — code is
 * always written by the team. The recruiter only takes care of people: she opens positions.
 */
const FLOW_STATUS: Record<Flow['status'], string> = {
  RUNNING: 'em andamento',
  AWAITING_APPROVAL: 'esperando o diretor aprovar a arquitetura',
  SUCCEEDED: 'PR aberto',
  FAILED: 'parou com erro',
  CANCELLED: 'cancelada',
};

const PLAN_STATUS: Record<Plan['status'], string> = {
  PLANNING: 'PO escrevendo as etapas',
  AWAITING_APPROVAL: 'esperando o diretor aprovar o plano',
  RUNNING: 'em execução',
  PAUSED: 'pausado',
  SUCCEEDED: 'concluído',
  CANCELLED: 'cancelado',
};

const STEP: Record<string, string> = {
  REQUIREMENTS: 'requisitos (PO)',
  ARCHITECTURE: 'arquitetura',
  DESIGN: 'design de UI/UX',
  DESIGN_REVIEW: 'revisão do design',
  PLAN: 'plano técnico',
  IMPLEMENTATION: 'implementação (Dev)',
  QA: 'testes (QA)',
  REVIEW: 'revisão de código',
  PULL_REQUEST: 'abrindo o PR',
};

const MAX_FLOWS = 15;
const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : '?');

export function flowLine(f: Flow): string {
  const running = f.steps.findLast((s) => s.status === 'RUNNING');
  const now = running
    ? `; agora: ${STEP[running.kind] ?? running.kind} com ${running.agentName}`
    : '';
  const done = f.steps.filter((s) => s.status === 'DONE').map((s) => STEP[s.kind] ?? s.kind);
  return [
    `- [${f.request.projectName}] "${f.request.title}" (${day(f.createdAt)}): ${FLOW_STATUS[f.status]}${now}.`,
    done.length ? ` Feito: ${[...new Set(done)].join(', ')}.` : '',
    f.reworks ? ` Retrabalhos: ${f.reworks}.` : '',
    f.pullRequestUrl ? ` PR: ${f.pullRequestUrl}.` : '',
    f.error ? ` Erro: ${f.error.slice(0, 200)}.` : '',
  ].join('');
}

export function planLine(p: Plan): string {
  const items = p.items
    .map((i, n) => `${n + 1}. ${i.title} (${i.status.toLowerCase()})`)
    .join('; ');
  return `- [${p.request.projectName}] plano "${p.request.goal.slice(0, 160)}": ${PLAN_STATUS[p.status]}${p.error ? ` (${p.error.slice(0, 160)})` : ''}. Etapas: ${items || 'ainda não escritas'}.`;
}

export interface ProjectsDeskOptions {
  knowledge?: KnowledgeBase;
  scholar?: ProjectScholar;
  /** The 1st floor's GitHub account: the manager knows every repository in it. */
  github?: { lister: RepositoryLister; token: string | null };
  now?: () => number;
}

const REPO_CACHE_MS = 5 * 60_000;
const MAX_REPOS_LISTED = 60;

const MAX_BUDGET_USD = 1000;
const DEFAULT_BUDGET_USD = 5;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

export class ProjectsDesk implements TurnDesk {
  private readonly flows: FlowStore;
  private readonly plans: PlanStore;
  private readonly knowledge: KnowledgeBase | undefined;
  private readonly scholar: ProjectScholar | undefined;
  private readonly github: ProjectsDeskOptions['github'];
  private readonly now: () => number;
  private repos: { at: number; list: RepositorySummary[] } | null = null;

  constructor(flows: FlowStore, plans: PlanStore, opts: ProjectsDeskOptions = {}) {
    this.flows = flows;
    this.plans = plans;
    this.knowledge = opts.knowledge;
    this.scholar = opts.scholar;
    this.github = opts.github;
    this.now = opts.now ?? Date.now;
  }

  /** The account's repositories (cached for a few minutes; GitHub errors become a line). */
  private async repositoriesContext(): Promise<string> {
    if (!this.github) return '';
    if (!this.github.token) {
      return '## Repositórios no GitHub do 1º andar\nSem token do GitHub no runner: não consigo ver.';
    }
    try {
      if (!this.repos || this.now() - this.repos.at > REPO_CACHE_MS) {
        this.repos = { at: this.now(), list: await this.github.lister.list(this.github.token) };
      }
    } catch (e) {
      return `## Repositórios no GitHub do 1º andar\nNão consegui listar agora (${e instanceof Error ? e.message.slice(0, 120) : 'erro'}).`;
    }
    const list = this.repos.list;
    const priv = list.filter((r) => r.private).length;
    const lines = list
      .slice(0, MAX_REPOS_LISTED)
      .map(
        (r) =>
          `- ${r.fullName} (${r.private ? 'privado' : 'público'}${r.language ? `, ${r.language}` : ''}${r.pushedAt ? `, último push ${r.pushedAt.slice(0, 10)}` : ''})${r.description ? `: ${clip(r.description, 100)}` : ''}`,
      );
    return [
      `## Repositórios no GitHub do 1º andar: ${list.length} no total (${priv} privados, ${list.length - priv} públicos), mais recentes primeiro`,
      ...lines,
      list.length > MAX_REPOS_LISTED ? `- … e mais ${list.length - MAX_REPOS_LISTED}.` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  async context(turn: TurnRequest): Promise<string> {
    const recent = (x: { createdAt: string }, y: { createdAt: string }) =>
      x.createdAt < y.createdAt ? 1 : -1;
    const flows = this.flows
      .list()
      .filter((f) => f.request.floorId === 'floor.1')
      .sort(recent)
      .slice(0, MAX_FLOWS);
    const plans = this.plans
      .list()
      .filter((p) => p.request.floorId === 'floor.1')
      .sort(recent)
      .slice(0, 8);
    return [
      `Hoje: ${turn.today}.`,
      plans.length
        ? `## Planos da equipe (mais novos primeiro)\n${plans.map(planLine).join('\n')}`
        : '## Planos\nNenhum.',
      flows.length
        ? `## Tarefas da equipe (mais novas primeiro)\n${flows.map(flowLine).join('\n')}`
        : '## Tarefas da equipe\nNenhuma ainda.',
      await this.repositoriesContext(),
      await this.knowledgeContext(turn.text),
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  /** What the base knows that is closest to what the director just said. */
  private async knowledgeContext(query: string): Promise<string> {
    if (!this.knowledge) return '';
    const known = this.knowledge.overview().slice(0, 12);
    const studying = known.filter((k) => this.scholar?.isStudying(k.repository));
    const lines = known.map(
      (k) =>
        `- ${k.repository}: ${k.chunks} trechos${k.studied ? ', repositório estudado' : ', ainda não estudado'}${studying.includes(k) ? ' (estudando agora)' : ''}.`,
    );
    const hits = await this.knowledge.search(null, query, 6).catch(() => []);
    return [
      `## Base de conhecimento\n${lines.length ? lines.join('\n') : 'Vazia: nenhum repositório estudado ainda.'}`,
      hits.length
        ? `## Trechos da base ligados à pergunta\n${hits.map((h) => `- [${h.repository}] ${h.title}: ${clip(h.text.replace(/\s+/g, ' '), 700)}`).join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  async apply(actions: unknown[], turn: TurnRequest, signal?: AbortSignal): Promise<TurnAction[]> {
    const done: TurnAction[] = [];
    let consulted = false;
    for (const raw of actions.slice(0, MAX_ACTIONS)) {
      const a = asRecord(raw);
      if (a.tipo === 'consultar') {
        if (consulted) {
          done.push({ kind: 'rejected', reason: 'uma consulta ao código por vez' });
          continue;
        }
        consulted = true;
        done.push(await this.consult(a, turn, signal));
      } else done.push(this.one(a, turn));
    }
    return done;
  }

  private one(a: Record<string, unknown>, turn: TurnRequest): TurnAction {
    switch (a.tipo) {
      case 'projeto': {
        const name = oneLine(a.nome, 80);
        if (!name) return { kind: 'rejected', reason: 'projeto sem nome' };
        const repo = a.repositorio === undefined || a.repositorio === '' ? '' : a.repositorio;
        const repository = repo ? validRepository(repo) : null;
        if (repo && !repository) {
          return { kind: 'rejected', reason: `repositório inválido: ${String(repo).slice(0, 60)}` };
        }
        // An existing repository only when the director named it in this call: a new project
        // never gets an old repository because its name looked alike (ADR-0022).
        if (repository && !directorNamed(repository, turn)) {
          return {
            kind: 'rejected',
            reason: `não liguei o projeto ao repositório existente ${repository}: você não disse que é ele. Para projeto novo, peça para criar o repositório.`,
          };
        }
        return {
          kind: 'project_requested',
          name,
          client: oneLine(a.cliente, 80),
          repository,
          description: oneLine(a.descricao, 500) ?? '',
        };
      }
      case 'repositorio': {
        const repoName = typeof a.nome === 'string' ? a.nome.trim() : '';
        if (!REPO_NAME.test(repoName) || repoName.endsWith('.git')) {
          return {
            kind: 'rejected',
            reason: `nome de repositório inválido: ${repoName.slice(0, 60)}`,
          };
        }
        const projectName = oneLine(a.projeto, 80) ?? repoName;
        return {
          kind: 'repo_requested',
          repoName,
          projectName,
          client: oneLine(a.cliente, 80),
          description: oneLine(a.descricao, 300) ?? '',
        };
      }
      case 'tarefa': {
        const project = oneLine(a.projeto, 80);
        const title = oneLine(a.titulo, 120);
        const description = typeof a.descricao === 'string' ? a.descricao.trim() : '';
        if (!project || !title) return { kind: 'rejected', reason: 'tarefa sem projeto ou título' };
        if (!description || description.length > 4000) {
          return { kind: 'rejected', reason: 'tarefa sem descrição' };
        }
        return { kind: 'task_requested', project, title, description };
      }
      case 'plano': {
        const project = oneLine(a.projeto, 80);
        const goal = typeof a.objetivo === 'string' ? a.objetivo.trim() : '';
        if (!project || !goal || goal.length > 4000) {
          return { kind: 'rejected', reason: 'plano sem projeto ou objetivo' };
        }
        const asked = Number(a.orcamento);
        const budgetUsd =
          Number.isFinite(asked) && asked > 0 && asked <= MAX_BUDGET_USD
            ? Math.round(asked * 100) / 100
            : DEFAULT_BUDGET_USD;
        return { kind: 'plan_requested', project, goal, budgetUsd };
      }
      case 'estudar': {
        const repository = validRepository(a.repositorio);
        if (!repository) return { kind: 'rejected', reason: 'repositório inválido' };
        if (!this.scholar) return { kind: 'rejected', reason: 'base de conhecimento desligada' };
        const started = this.scholar.study(repository, {
          employeeId: turn.employeeId,
          agentName: turn.agentName,
        });
        return started
          ? { kind: 'study_started', repository }
          : { kind: 'rejected', reason: `já estou estudando ${repository}` };
      }
      default:
        return { kind: 'rejected', reason: 'ação desconhecida' };
    }
  }

  private async consult(
    a: Record<string, unknown>,
    turn: TurnRequest,
    signal?: AbortSignal,
  ): Promise<TurnAction> {
    const repository = validRepository(a.repositorio);
    const question = oneLine(a.pergunta, 600);
    if (!repository || !question)
      return { kind: 'rejected', reason: 'consulta sem repositório ou pergunta' };
    if (!this.scholar) return { kind: 'rejected', reason: 'leitura de código desligada' };
    const hits = this.knowledge
      ? await this.knowledge.search([repository], question, 4).catch(() => [])
      : [];
    try {
      const answer = await this.scholar.ask(
        repository,
        question,
        hits,
        { employeeId: turn.employeeId, agentName: turn.agentName },
        signal,
      );
      if (!answer) return { kind: 'rejected', reason: 'não achei a resposta no código' };
      return { kind: 'code_answered', repository, question, answer };
    } catch (e) {
      return {
        kind: 'rejected',
        reason: `não consegui ler o código: ${e instanceof Error ? e.message.slice(0, 160) : 'erro'}`,
      };
    }
  }
}

const SENIORITY = ['INTERN', 'JUNIOR', 'MID', 'SENIOR', 'STAFF', 'PRINCIPAL'];
const ROLE = /^[A-Z][A-Z_]{1,39}$/;

/** The recruiter only takes care of people: she opens a job position and the browser hires. */
export class RecruiterDesk implements TurnDesk {
  async context(): Promise<string> {
    return '';
  }

  async apply(actions: unknown[]): Promise<TurnAction[]> {
    return actions.slice(0, MAX_ACTIONS).map((raw): TurnAction => {
      const a = asRecord(raw);
      if (a.tipo !== 'vaga') {
        return {
          kind: 'rejected',
          reason: 'o RH só abre vagas; projetos são com o gerente de projetos',
        };
      }
      const role = typeof a.cargo === 'string' ? a.cargo.trim().toUpperCase() : '';
      if (!ROLE.test(role)) return { kind: 'rejected', reason: 'vaga sem cargo' };
      const seniority =
        typeof a.senioridade === 'string' && SENIORITY.includes(a.senioridade.toUpperCase())
          ? a.senioridade.toUpperCase()
          : 'MID';
      const skills = (Array.isArray(a.habilidades) ? a.habilidades : [])
        .map((s) => oneLine(s, 30))
        .filter((s): s is string => s !== null)
        .slice(0, 8);
      return { kind: 'position_requested', role, seniority, skills };
    });
  }
}

const words = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Whether the director mentioned this repository in the call (this turn or earlier ones): its
 * name, spoken or written ("loja ana" = loja-ana), or every word of it.
 */
export function directorNamed(
  repository: string,
  turn: Pick<TurnRequest, 'text' | 'history'>,
): boolean {
  const name = words(repository.split('/').pop() ?? '');
  if (!name) return false;
  const mentions = (text: string) => {
    const said = ` ${words(text)} `;
    if (said.includes(` ${name} `)) return true;
    const joined = name.replace(/ /g, '');
    if (joined.length >= 6 && said.replace(/ /g, '').includes(joined)) return true;
    const parts = name.split(' ').filter((w) => w.length >= 3);
    return parts.length > 0 && parts.every((w) => said.includes(` ${w} `));
  };
  const director = [
    turn.text,
    ...turn.history.filter((h) => h.from === 'director').map((h) => h.text),
  ];
  if (director.some(mentions)) return true;
  // The manager asked "is it repository X?" and the director said yes in this turn.
  const lastAgent = turn.history.filter((h) => h.from === 'agent').at(-1)?.text ?? '';
  return mentions(lastAgent) && YES.test(` ${words(turn.text)} `);
}

const YES = / (sim|isso|esse|essa|pode|exato|correto|certo|confirmo|usa|use|pode ser) /;
