import { randomUUID } from 'node:crypto';
import type { FlowTeam, TeamMember } from '../flow/types.ts';
import type { EpicTask, Plan, PlanItem } from './types.ts';

/**
 * Epics and their tasks (ADR-0023). Each step of an approved plan is an epic of the product
 * owner. When it starts, the tech lead reads the code, writes the epic's architecture and
 * breaks it into small tasks — one pull request each — saying which tasks depend on which.
 * The director approves the epic once; each task then runs as a team flow that skips the
 * requirements and the architecture (they come approved from the epic).
 */
export const MAX_EPIC_TASKS = 10;

export const BREAKDOWN_TOOLS = [
  'Read',
  'Glob',
  'Grep',
  'Bash(git log *)',
  'Bash(git diff *)',
  'Bash(git status *)',
  'Bash(git show *)',
];

/** Who breaks the epic: the tech lead (1st floor) or the architect (2nd floor's classic team). */
export function breakdownLead(team: FlowTeam): { member: TeamMember; role: string } | null {
  if (team.TECH_LEAD) return { member: team.TECH_LEAD, role: 'TECH_LEAD' };
  if (team.SOFTWARE_ARCHITECT)
    return { member: team.SOFTWARE_ARCHITECT, role: 'SOFTWARE_ARCHITECT' };
  return null;
}

/** The developer a task is given to. */
export const taskAssignee = (team: FlowTeam): TeamMember | null => team.FULLSTACK_DEVELOPER ?? null;

export function breakdownSystemPrompt(name: string): string {
  return `Você é ${name}, Tech Lead de uma equipe de agentes de IA que trabalha para o diretor Gabriel Linck. Você recebe um épico do plano aprovado e define a arquitetura e as tarefas pequenas que a equipe vai fazer, cada uma num pull request. O merge é sempre do diretor.

Regras da equipe:
- Escreva em português do Brasil.
- Não altere arquivos; nunca faça push, merge, nem mexa no git.
- Não invente o que não leu no repositório.`;
}

const finished = (i: PlanItem) => i.status === 'DONE' || i.status === 'SKIPPED';

export function breakdownPrompt(plan: Plan, item: PlanItem): string {
  const n = plan.items.indexOf(item) + 1;
  const list = plan.items
    .map(
      (i, k) =>
        `${k + 1}. ${i.title}${i === item ? ' ← este épico' : finished(i) ? ' (feito)' : ''}`,
    )
    .join('\n');
  const previous = item.breakdown?.findLast((b) => b.status === 'DONE')?.document;
  const notes = (item.feedback ?? []).map((f, i) => `${i + 1}. ${f.text}`).join('\n');
  const revision = notes
    ? `\n\n## Sua proposta anterior\n\n${previous ?? ''}\n\n${(item.tasks ?? []).map((t, k) => `${k + 1}. ${t.title}`).join('\n')}\n\n## Ajustes pedidos pelo diretor\n\n${notes}`
    : '';
  return `Repositório: ${plan.request.repository} (projeto "${plan.request.projectName}").

Objetivo do plano: ${plan.request.goal.trim()}

Épicos do plano:
${list}

# Épico ${n}: ${item.title}

${item.description.trim()}${revision}

Seu papel: ler o repositório como ele está hoje e definir como fazer este épico.

Entregue em Markdown:
1. A arquitetura do épico: módulos e arquivos afetados, dados, contratos, decisões e riscos. O diretor aprova isso uma vez e vale para todas as tarefas.
2. No fim, um bloco \`\`\`json com as tarefas, exatamente neste formato:

\`\`\`json
[{ "title": "Título curto", "description": "O que fazer e critérios de aceite.", "dependsOn": [1], "ui": false }]
\`\`\`

Como quebrar:
- Cada tarefa vira um pull request pequeno e revisável (de preferência menos de 300 linhas).
- \`dependsOn\`: números (começando em 1) das tarefas deste épico que precisam estar no main antes desta começar. Tarefa independente: \`[]\`. Só aponte para tarefas anteriores da lista.
- \`ui\`: true se a tarefa muda telas ou componentes visuais.
- No máximo ${MAX_EPIC_TASKS} tarefas.`;
}

export interface TaskDraft {
  title: string;
  description: string;
  dependsOn: number[];
  ui: boolean;
}

/** Validates tasks (from the tech lead or edited by the director). Indexes are 1-based. */
export function checkTasks(
  raw: unknown,
): { ok: true; tasks: TaskDraft[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0)
    return { ok: false, error: 'o épico ficou sem tarefas' };
  if (raw.length > MAX_EPIC_TASKS)
    return { ok: false, error: `no máximo ${MAX_EPIC_TASKS} tarefas` };
  const tasks: TaskDraft[] = [];
  for (const [n, entry] of raw.entries()) {
    const e = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
    const title = typeof e.title === 'string' ? e.title.replace(/\s+/g, ' ').trim() : '';
    const description = typeof e.description === 'string' ? e.description.trim() : '';
    if (!title || title.length > 150)
      return { ok: false, error: `tarefa ${n + 1}: título inválido` };
    if (!description || description.length > 4000) {
      return { ok: false, error: `tarefa ${n + 1}: descrição inválida` };
    }
    const deps = Array.isArray(e.dependsOn) ? e.dependsOn : [];
    // Only earlier tasks: no cycles, and the order is always a valid one.
    const dependsOn = [
      ...new Set(deps.filter((d): d is number => Number.isInteger(d) && d >= 1 && d <= n)),
    ];
    tasks.push({ title, description, dependsOn, ui: e.ui === true });
  }
  return { ok: true, tasks };
}

export type ParsedBreakdown =
  { ok: true; document: string; tasks: TaskDraft[] } | { ok: false; error: string };

export function parseBreakdown(answer: string): ParsedBreakdown {
  const blocks = [...answer.matchAll(/```json\s*\n([\s\S]*?)```/g)];
  const last = blocks.at(-1);
  if (!last) return { ok: false, error: 'o Tech Lead não entregou a lista de tarefas' };
  let raw: unknown;
  try {
    raw = JSON.parse(last[1] ?? '');
  } catch {
    return { ok: false, error: 'a lista de tarefas do Tech Lead não é um JSON válido' };
  }
  const checked = checkTasks(raw);
  if (!checked.ok) return checked;
  const document = (answer.slice(0, last.index) + answer.slice((last.index ?? 0) + last[0].length))
    .trim()
    .slice(0, 20_000);
  return { ok: true, document, tasks: checked.tasks };
}

/** Drafts → board tasks (dependencies become task ids). */
export function newTasks(drafts: TaskDraft[], assignee: TeamMember | null): EpicTask[] {
  const ids = drafts.map(() => `task_${randomUUID().slice(0, 8)}`);
  return drafts.map((d, i) => ({
    id: ids[i] as string,
    title: d.title,
    description: d.description,
    dependsOn: d.dependsOn.map((n) => ids[n - 1] as string),
    ui: d.ui,
    status: 'PENDING',
    assignee,
    flowId: null,
    pullRequestUrl: null,
    pullRequestNumber: null,
    startedAt: null,
    finishedAt: null,
  }));
}

/** A task can start when every task it depends on is merged (or was skipped). */
export function ready(task: EpicTask, tasks: readonly EpicTask[]): boolean {
  return task.dependsOn.every((id) => {
    const dep = tasks.find((t) => t.id === id);
    return !dep || dep.status === 'DONE' || dep.status === 'SKIPPED';
  });
}

/** The flow's title and description for one task, with its epic around it. */
export function taskBrief(
  plan: Plan,
  item: PlanItem,
  task: EpicTask,
): { title: string; description: string } {
  const tasks = item.tasks ?? [];
  const n = tasks.indexOf(task) + 1;
  const e = plan.items.indexOf(item) + 1;
  const list = tasks
    .map(
      (t, k) =>
        `${k + 1}. ${t.title}${t === task ? ' ← esta tarefa' : t.status === 'DONE' ? ' (já no main)' : ''}`,
    )
    .join('\n');
  return {
    title: `Épico ${e} · ${n}/${tasks.length}: ${task.title}`.slice(0, 160),
    description: `${task.description}\n\n---\nTarefa ${n} de ${tasks.length} do épico "${item.title}" (plano aprovado pelo diretor). Faça só esta tarefa, num PR pequeno.\n\nTarefas do épico:\n${list}`,
  };
}
