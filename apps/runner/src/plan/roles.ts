import { MAX_PLAN_ITEMS, type Plan, type PlanItem } from './types.ts';

/** The product owner only reads while planning. */
export const PLANNING_TOOLS = [
  'Read',
  'Glob',
  'Grep',
  'Bash(git log *)',
  'Bash(git diff *)',
  'Bash(git status *)',
  'Bash(git show *)',
];

export function planningSystemPrompt(plan: Plan): string {
  const po = plan.request.team.PRODUCT_OWNER;
  return `Você é ${po.agentName}, Product Owner de uma equipe de agentes de IA que trabalha para o diretor Gabriel Linck. Agora você planeja um objetivo grande do diretor: cada etapa do seu plano vai virar uma tarefa da equipe (PO → Arquiteto → aprovação do diretor → Tech Lead → Dev → QA → Revisor → pull request). O merge é sempre do diretor.

Regras da equipe:
- Escreva em português do Brasil.
- Não altere arquivos; nunca faça push, merge, nem mexa no git.
- Não invente o que não leu no repositório.`;
}

const done = (i: PlanItem) => i.status === 'DONE' || i.status === 'SKIPPED';

export function planningPrompt(plan: Plan): string {
  const r = plan.request;
  const previous = [...plan.planning].reverse().find((p) => p.status === 'DONE')?.document;
  const notes = plan.feedback.map((f, i) => `${i + 1}. ${f.text}`).join('\n');
  const revision =
    notes && plan.items.length
      ? `\n\n## Plano anterior\n\n${previous ?? ''}\n\n${plan.items.map((i, n) => `${n + 1}. ${i.title}`).join('\n')}\n\n## Ajustes pedidos pelo diretor\n\n${notes}`
      : '';
  return `Repositório: ${r.repository} (projeto "${r.projectName}").

# Objetivo do diretor

${r.goal.trim()}${revision}

Seu papel: transformar o objetivo num plano de etapas. Leia o repositório para entender o que já existe.

Como quebrar:
${
  r.mode === 'epics'
    ? `- Cada etapa é um épico: uma entrega com valor para o usuário. Quando o épico começar, o Tech Lead lê o código e o quebra em tarefas pequenas (um pull request cada); você não precisa listar as tarefas.
- Ordene os épicos para que cada um funcione sobre os anteriores.
- No máximo ${MAX_PLAN_ITEMS} épicos.
- A descrição de cada épico é bem descritiva: o que entregar, regras de negócio, e como saber que está pronto (critérios de aceite).`
    : `- Cada etapa vira um pull request pequeno e revisável (de preferência menos de 400 linhas).
- Ordene para que cada etapa funcione sozinha sobre as anteriores: a próxima só começa depois do merge da anterior.
- No máximo ${MAX_PLAN_ITEMS} etapas. Prefira poucas etapas bem definidas.
- A descrição de cada etapa diz o que entregar e como saber que está pronta (critérios de aceite).`
}

Entregue: um resumo curto do plano (o que existe hoje, a estratégia, riscos) e, no fim, um bloco \`\`\`json com a lista, exatamente neste formato:

\`\`\`json
[{ "title": "Título curto da etapa", "description": "O que entregar e critérios de aceite." }]
\`\`\``;
}

export type ParsedPlan =
  | { ok: true; document: string; items: Array<{ title: string; description: string }> }
  | { ok: false; error: string };

/** Reads the product owner's answer: Markdown plus the last ```json list of steps. */
export function parsePlan(answer: string): ParsedPlan {
  const blocks = [...answer.matchAll(/```json\s*\n([\s\S]*?)```/g)];
  const last = blocks.at(-1);
  if (!last) return { ok: false, error: 'o PO não entregou a lista de etapas' };
  let raw: unknown;
  try {
    raw = JSON.parse(last[1] ?? '');
  } catch {
    return { ok: false, error: 'a lista de etapas do PO não é um JSON válido' };
  }
  const checked = checkItems(raw);
  if (!checked.ok) return checked;
  const document = (answer.slice(0, last.index) + answer.slice((last.index ?? 0) + last[0].length))
    .trim()
    .slice(0, 20_000);
  return { ok: true, document, items: checked.items };
}

/** Validates a list of steps (from the product owner or edited by the director). */
export function checkItems(
  raw: unknown,
):
  | { ok: true; items: Array<{ title: string; description: string }> }
  | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: 'a lista de etapas está vazia' };
  }
  if (raw.length > MAX_PLAN_ITEMS) {
    return { ok: false, error: `no máximo ${MAX_PLAN_ITEMS} etapas` };
  }
  const items: Array<{ title: string; description: string }> = [];
  for (const [n, entry] of raw.entries()) {
    const e = entry as { title?: unknown; description?: unknown } | null;
    const title = typeof e?.title === 'string' ? e.title.replace(/\s+/g, ' ').trim() : '';
    const description = typeof e?.description === 'string' ? e.description.trim() : '';
    if (!title || title.length > 150)
      return { ok: false, error: `etapa ${n + 1}: título inválido` };
    if (!description || description.length > 4000) {
      return { ok: false, error: `etapa ${n + 1}: descrição inválida` };
    }
    items.push({ title, description });
  }
  return { ok: true, items };
}

/** The task a step hands to the team flow: the step, with the plan around it. */
export function stepTask(plan: Plan, item: PlanItem): { title: string; description: string } {
  const n = plan.items.indexOf(item) + 1;
  const total = plan.items.length;
  const list = plan.items
    .map((i, k) => {
      const mark = i === item ? ' ← esta etapa' : done(i) ? ' (já feita)' : '';
      return `${k + 1}. ${i.title}${mark}`;
    })
    .join('\n');
  return {
    title: `Etapa ${n}/${total}: ${item.title}`.slice(0, 160),
    description: `${item.description}\n\n---\nEsta tarefa é a etapa ${n} de ${total} de um plano aprovado pelo diretor. Faça só esta etapa; as anteriores já estão na branch base.\n\nObjetivo do plano: ${plan.request.goal.trim()}\n\nEtapas:\n${list}`,
  };
}
