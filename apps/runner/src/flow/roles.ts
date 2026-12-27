import type { WorkKind } from './pipeline.ts';
import type { Flow, FlowRole, FlowStep, StepKind, Verdict } from './types.ts';

/** How often QA or review may send the work back before the flow stops for the director. */
export const MAX_REWORKS = 2;

const READ = ['Read', 'Glob', 'Grep'];
const GIT_READ = ['Bash(git log *)', 'Bash(git diff *)', 'Bash(git status *)', 'Bash(git show *)'];
const GIT_WRITE = ['Bash(git add *)', 'Bash(git commit *)'];

const LABEL: Record<FlowRole, string> = {
  PRODUCT_OWNER: 'Product Owner',
  SOFTWARE_ARCHITECT: 'Arquiteto(a) de Software',
  TECH_LEAD: 'Tech Lead',
  FULLSTACK_DEVELOPER: 'Dev Full Stack',
  QA_ENGINEER: 'QA',
  CODE_REVIEWER: 'Revisor(a) de código',
  UI_DESIGNER: 'Designer de UI/UX',
  DESIGN_REVIEWER: 'Revisor(a) de UI/UX',
};

const FLOW_LINE = {
  classic: 'PO → Arquiteto → aprovação do diretor → Tech Lead → Dev → QA → Revisor → pull request',
  product:
    'PO → Tech Lead (arquitetura) → aprovação do diretor → Designer de UI/UX → Revisor de UI/UX → Tech Lead (plano) → Dev → Tech Lead (revisão de código) → pull request',
} as const;

const commandTools = (cmd: string | undefined) => (cmd ? [`Bash(${cmd})`, `Bash(${cmd} *)`] : []);

/**
 * Tools per role: decided here, never by the caller. Only the developer writes code; whoever
 * checks the result (QA, or the tech lead reviewing on the 1st floor) may run the tests.
 */
export function toolsFor(role: FlowRole, flow: Flow, kind?: WorkKind): string[] {
  const { setupCommand, testCommand } = flow.request;
  const run = [...commandTools(setupCommand), ...commandTools(testCommand)];
  if (role === 'FULLSTACK_DEVELOPER') {
    return [...READ, 'Edit', 'Write', ...GIT_READ, ...GIT_WRITE, ...run];
  }
  if (role === 'QA_ENGINEER' || (role === 'TECH_LEAD' && kind === 'REVIEW')) {
    return [...READ, ...GIT_READ, ...run];
  }
  return [...READ, ...GIT_READ];
}

const RULES = `Regras da equipe:
- Escreva em português do Brasil.
- Nunca faça push, merge, nem mexa em remotes ou na configuração do git: o runner publica a branch.
- Não invente resultados: se não conseguiu rodar algo, diga isso.
- Sua resposta final (a última mensagem) é o seu documento de entrega, em Markdown.`;

export function systemPromptFor(role: FlowRole, flow: Flow): string {
  const who = flow.request.team[role];
  const name = who?.agentName ?? LABEL[role];
  return `Você é ${name}, ${LABEL[role]} de uma equipe de agentes de IA que trabalha para o diretor Gabriel Linck. A equipe segue o fluxo: ${FLOW_LINE[flow.request.pipeline ?? 'classic']}. O merge é sempre do diretor.\n\n${RULES}`;
}

function latest(flow: Flow, kind: StepKind): FlowStep | undefined {
  return [...flow.steps].reverse().find((s) => s.kind === kind && s.status === 'DONE');
}

function section(title: string, body: string | null | undefined): string {
  return body ? `\n\n## ${title}\n\n${body.trim()}` : '';
}

function task(flow: Flow): string {
  const r = flow.request;
  return `Repositório: ${r.repository} (projeto "${r.projectName}"). Você está na branch de trabalho ${flow.branch}.\n\n# Tarefa do diretor: ${r.title}\n\n${r.description.trim()}`;
}

const VERDICT_LINE =
  'Termine a resposta com uma linha exatamente assim: `VEREDITO: APROVADO` ou `VEREDITO: MUDANÇAS`.';

/** The prompt of a step: the task, what the earlier roles delivered and the role's job. */
export function promptFor(kind: Exclude<StepKind, 'PULL_REQUEST'>, flow: Flow): string {
  // An epic's task (ADR-0023) brings them approved from the epic.
  const req = latest(flow, 'REQUIREMENTS')?.document ?? flow.request.epic?.requirements;
  const arch = latest(flow, 'ARCHITECTURE')?.document ?? flow.request.epic?.architecture;
  const plan = latest(flow, 'PLAN')?.document;
  const design = latest(flow, 'DESIGN')?.document;
  const { setupCommand, testCommand } = flow.request;
  const commands = [
    setupCommand ? `- Instalar dependências: \`${setupCommand}\`` : null,
    testCommand ? `- Rodar os testes: \`${testCommand}\`` : null,
  ]
    .filter(Boolean)
    .join('\n');
  switch (kind) {
    case 'REQUIREMENTS':
      return `${task(flow)}\n\nSeu papel: refinar a tarefa. Leia o repositório só o necessário para entender o contexto. Não altere arquivos.\n\nEntregue: objetivo, escopo (o que entra e o que fica de fora), critérios de aceite numerados e testáveis, e dúvidas em aberto (se houver).`;
    case 'ARCHITECTURE': {
      const notes = flow.feedback.map((f, i) => `${i + 1}. ${f.text}`).join('\n');
      return `${task(flow)}${section('Requisitos (PO)', req)}${section('Arquitetura anterior', notes ? arch : null)}${notes ? `\n\n## Ajustes pedidos pelo diretor\n\n${notes}` : ''}\n\nSeu papel: propor a solução técnica. Leia o repositório para seguir os padrões que já existem. Não altere arquivos. O diretor vai ler e aprovar antes de alguém implementar.\n\nEntregue: abordagem, arquivos e módulos afetados, decisões e alternativas descartadas, riscos, e como testar.`;
    }
    case 'DESIGN': {
      const asked = [...flow.steps]
        .reverse()
        .find((s) => s.kind === 'DESIGN_REVIEW' && s.verdict === 'CHANGES');
      return `${task(flow)}${section('Requisitos (PO)', req)}${section('Arquitetura aprovada pelo diretor', arch)}${asked ? `${section('Design anterior', design)}${section('Ajustes pedidos pelo revisor de UI/UX', asked.document)}` : ''}\n\nSeu papel: desenhar as telas e a experiência desta tarefa${asked ? ', com os ajustes pedidos' : ''}. Leia o repositório para seguir os componentes, estilos e textos que já existem. Não altere arquivos: o Dev implementa a partir do seu documento.\n\nEntregue: cada tela ou componente afetado com um wireframe em texto (blocos e hierarquia), comportamento e estados (vazio, carregando, erro, sucesso), textos exatos da interface, responsividade (celular e desktop) e acessibilidade (foco, contraste, leitores de tela). Se a tarefa não tem interface, diga isso em uma linha e descreva só a experiência (mensagens, fluxos).`;
    }
    case 'DESIGN_REVIEW':
      return `${task(flow)}${section('Requisitos (PO)', req)}${section('Design proposto', design)}\n\nSeu papel: revisar o design como lead de UI/UX. Ele cobre os requisitos? Segue os padrões visuais do repositório? Tem todos os estados, textos claros, versão para celular e acessibilidade? Não altere arquivos.\n\nEntregue: os problemas por gravidade e o que ajustar. Aprove só se o Dev puder implementar sem adivinhar nada.\n\n${VERDICT_LINE}`;
    case 'PLAN':
      return `${task(flow)}${section('Requisitos (PO)', req)}${section('Arquitetura aprovada pelo diretor', arch)}${section('Design aprovado (UI/UX)', design)}\n\nSeu papel: quebrar a arquitetura aprovada em passos pequenos e ordenados para o Dev. Não altere arquivos.\n\nEntregue: lista numerada de passos (o que mudar em cada arquivo), os testes a escrever ou ajustar, e o que o QA deve verificar.`;
    case 'IMPLEMENTATION': {
      const rejected = [...flow.steps]
        .reverse()
        .find((s) => (s.kind === 'QA' || s.kind === 'REVIEW') && s.verdict === 'CHANGES');
      const rework = rejected
        ? section(
            `Correções pedidas (${rejected.kind === 'QA' ? 'QA' : 'Revisor'})`,
            rejected.document,
          )
        : '';
      return `${task(flow)}${section('Requisitos (PO)', req)}${section('Arquitetura aprovada', arch)}${section('Design aprovado (UI/UX)', design)}${section('Plano do Tech Lead', plan)}${rework}\n\nSeu papel: implementar${rejected ? ' as correções pedidas' : ' o plano'} nesta branch. Faça commits pequenos com mensagens claras em inglês (git add + git commit); o que ficar sem commit o runner commita no fim. O Bash só aceita os comandos git de leitura, git add, git commit e os comandos listados: para conferir arquivos, use Read e Grep. Escreva ou ajuste testes.${commands ? `\n\nComandos permitidos:\n${commands}` : ''}\n\nEntregue: o que mudou (arquivos e commits), como testou e o resultado real dos testes.`;
    }
    case 'QA':
      return `${task(flow)}${section('Requisitos (PO)', req)}${section('Plano do Tech Lead', plan)}${section('Entrega do Dev', latest(flow, 'IMPLEMENTATION')?.document)}\n\nSeu papel: verificar se os critérios de aceite foram cumpridos. Use git diff/log para ver o que mudou. Não altere arquivos.${commands ? `\n\nComandos permitidos:\n${commands}` : '\n\nNão há comando de testes configurado: verifique lendo o código.'}\n\nEntregue: cada critério de aceite com OK ou falha e a evidência, a saída real dos testes, e os problemas encontrados.\n\n${VERDICT_LINE}`;
    case 'REVIEW':
      if ((flow.request.pipeline ?? 'classic') === 'product') {
        return `${task(flow)}${section('Requisitos (PO)', req)}${section('Arquitetura aprovada', arch)}${section('Design aprovado (UI/UX)', design)}${section('Entrega do Dev', latest(flow, 'IMPLEMENTATION')?.document)}\n\nSeu papel: revisar o código desta branch como Tech Lead (use git diff/log contra a branch base). Não altere arquivos. Verifique os critérios de aceite do PO, se a interface segue o design aprovado, bugs, falhas de segurança e código difícil de manter.${commands ? `\n\nRode os testes:\n${commands}` : '\n\nNão há comando de testes configurado: verifique lendo o código.'}\n\nEntregue: cada critério de aceite com OK ou falha, a saída real dos testes, e os problemas por gravidade (arquivo e linha) com o que corrigir.\n\n${VERDICT_LINE}`;
      }
      return `${task(flow)}${section('Arquitetura aprovada', arch)}${section('Relatório do QA', latest(flow, 'QA')?.document)}\n\nSeu papel: revisar o código desta branch como num code review (use git diff/log contra a branch base). Não altere arquivos. Procure bugs, falhas de segurança, desvios da arquitetura aprovada e código difícil de manter.\n\nEntregue: os problemas por gravidade (arquivo e linha) e o que corrigir. Aprove só se não houver nada que impeça o merge.\n\n${VERDICT_LINE}`;
  }
}

/** Reads the verdict line. No line counts as "changes": nothing is approved by default. */
export function readVerdict(document: string): Verdict {
  const all = [...document.matchAll(/VEREDITO:\s*\**\s*(APROVADO|MUDAN[ÇC]AS|REPROVADO)/gi)];
  const last = all.at(-1)?.[1]?.toUpperCase();
  return last === 'APROVADO' ? 'APPROVED' : 'CHANGES';
}

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}\n\n…` : s);

/** Description of the team's pull request: the documents of every role. */
export function pullRequestBody(flow: Flow, floorName: string): string {
  const doc = (kind: StepKind) => latest(flow, kind);
  const part = (title: string, kind: StepKind) => {
    const step = doc(kind);
    return step?.document
      ? `\n\n## ${title}${step.agentName ? ` — ${step.agentName}` : ''}\n\n${clip(step.document.trim(), 8000)}`
      : '';
  };
  const epic = flow.request.epic;
  const fromEpic = epic
    ? `\n\n## Épico: ${epic.title}\n\n${clip(epic.requirements.trim(), 4000)}\n\n## Arquitetura do épico (aprovada pelo diretor)\n\n${clip(epic.architecture.trim(), 8000)}`
    : '';
  const body = `Tarefa do diretor: **${flow.request.title}**\n\n${flow.request.description.trim()}\n\n> Feito pela equipe de IA do ${floorName}. O merge é do diretor.${fromEpic}${part('Requisitos', 'REQUIREMENTS')}${part('Arquitetura (aprovada pelo diretor)', 'ARCHITECTURE')}${part('Design (UI/UX)', 'DESIGN')}${part('Revisão do design', 'DESIGN_REVIEW')}${part('Plano', 'PLAN')}${part('Implementação', 'IMPLEMENTATION')}${part('QA', 'QA')}${part('Revisão', 'REVIEW')}`;
  return clip(body, 60_000);
}
