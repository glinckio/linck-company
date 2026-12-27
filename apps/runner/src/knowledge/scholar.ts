import type { Flow } from '../flow/types.ts';
import type { RunManager } from '../manager.ts';
import type { KnowledgeBase, KnowledgeHit } from './base.ts';

/**
 * How the knowledge grows (ADR-0022), and how the project manager reads code:
 * - every finished team task adds its documents (requirements → review, PR link);
 * - "estudar o repositório": one read-only run that writes the project's overview;
 * - code questions: one read-only run on a fresh clone; the answer is kept too.
 * Runs are read-only (`Read`, `Glob`, `Grep`, git reads): the manager never writes code.
 */
const READ_TOOLS = [
  'Read',
  'Glob',
  'Grep',
  'Bash(git log *)',
  'Bash(git show *)',
  'Bash(git ls-files *)',
];

export interface Who {
  employeeId: string;
  agentName: string;
}

const STEP_TITLE: Record<string, string> = {
  REQUIREMENTS: 'Requisitos (PO)',
  ARCHITECTURE: 'Arquitetura aprovada',
  DESIGN: 'Design de UI/UX',
  DESIGN_REVIEW: 'Revisão do design',
  PLAN: 'Plano técnico',
  IMPLEMENTATION: 'Implementação',
  QA: 'QA',
  REVIEW: 'Revisão de código',
};

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** One finished task as a knowledge document. */
export function flowDocument(flow: Flow): string {
  const parts = [
    `Tarefa "${flow.request.title}" (${flow.finishedAt?.slice(0, 10) ?? '?'}) — ${flow.status === 'SUCCEEDED' ? `PR ${flow.pullRequestUrl ?? ''}` : flow.status}.`,
    flow.request.description,
  ];
  for (const kind of Object.keys(STEP_TITLE)) {
    const step = [...flow.steps].reverse().find((s) => s.kind === kind && s.status === 'DONE');
    if (step?.document) parts.push(`## ${STEP_TITLE[kind]}\n${clip(step.document.trim(), 6000)}`);
  }
  return parts.join('\n\n');
}

const STUDY_PROMPT = `Estude este repositório para que o gerente de projetos consiga responder ao diretor
sem abrir o código toda vez. Leia README, configuração, estrutura de pastas e os módulos principais.
Não altere arquivos.

Entregue em Markdown, com estas seções (seja concreto: nomes de arquivos, rotas, entidades):
## Visão geral
## Regras de negócio
## Arquitetura e módulos
## Dados e integrações
## Como rodar e testar
## Estado atual e dívidas técnicas`;

const SYSTEM = (name: string) =>
  `Você é ${name}, gerente de projetos da equipe de agentes de IA do diretor Gabriel Linck. Você lê código para entender e explicar; nunca altera arquivos. Escreva em português do Brasil. Não invente: se não encontrou, diga.`;

export class ProjectScholar {
  private readonly base: KnowledgeBase;
  private readonly runs: RunManager;
  private readonly quick: RunManager;
  private readonly studying = new Map<string, Promise<void>>();

  /** `runs`: the main lane (long studies); `quick`: questions asked during a call. */
  constructor(base: KnowledgeBase, runs: RunManager, quick: RunManager = runs) {
    this.base = base;
    this.runs = runs;
    this.quick = quick;
  }

  /** A finished team task becomes knowledge of its repository. */
  async learnFlow(flow: Flow): Promise<void> {
    if (flow.status !== 'SUCCEEDED') return;
    await this.base.add(
      flow.request.repository,
      `flow:${flow.id}`,
      `Tarefa: ${flow.request.title}`,
      flowDocument(flow),
    );
  }

  isStudying(repository: string): boolean {
    return this.studying.has(repository);
  }

  /** Starts studying a repository in the background (one at a time per repository). */
  study(repository: string, who: Who): boolean {
    if (this.studying.has(repository)) return false;
    const job = (async () => {
      const run = await this.runs.submit({
        floorId: 'floor.1',
        repository,
        label: 'Estudo do repositório',
        employeeId: who.employeeId,
        agentName: who.agentName,
        role: 'PROJECT_MANAGER',
        prompt: STUDY_PROMPT,
        systemPrompt: SYSTEM(who.agentName),
        allowedTools: READ_TOOLS,
        model: 'sonnet',
        push: false,
        timeoutMinutes: 20,
      });
      const done = await this.runs.waitFinal(run.id);
      const doc = done?.status === 'SUCCEEDED' ? (done.result?.summary ?? '') : '';
      if (doc.trim())
        await this.base.add(repository, `study:${run.id}`, 'Estudo do repositório', doc);
    })()
      .catch(() => undefined)
      .finally(() => this.studying.delete(repository));
    this.studying.set(repository, job);
    return true;
  }

  /** Resolves when a study ends (tests). */
  async idle(repository: string): Promise<void> {
    await this.studying.get(repository);
  }

  /**
   * Answers a question by reading the code (and what the base already knows). Waits for the
   * run; `signal` cancels it. The answer is kept as knowledge.
   */
  async ask(
    repository: string,
    question: string,
    hits: KnowledgeHit[],
    who: Who,
    signal?: AbortSignal,
  ): Promise<string> {
    const known = hits.length
      ? `\n\nO que a base de conhecimento já diz:\n${hits.map((h) => `- ${h.title}: ${clip(h.text, 800)}`).join('\n')}`
      : '';
    const run = await this.quick.submit({
      floorId: 'floor.1',
      repository,
      label: 'Consulta ao código',
      employeeId: who.employeeId,
      agentName: who.agentName,
      role: 'PROJECT_MANAGER',
      prompt: `Pergunta do diretor sobre o repositório ${repository}: ${question}${known}\n\nProcure no código e responda de forma curta e direta (vai ser lida em voz alta): no máximo 3 frases, sem listas nem blocos de código. Cite arquivos só pelo nome quando ajudar.`,
      systemPrompt: SYSTEM(who.agentName),
      allowedTools: READ_TOOLS,
      model: 'sonnet',
      push: false,
      timeoutMinutes: 5,
    });
    const cancel = () => void this.quick.cancel(run.id);
    if (signal?.aborted) cancel();
    else signal?.addEventListener('abort', cancel, { once: true });
    try {
      const done = await this.quick.waitFinal(run.id);
      if (done?.status !== 'SUCCEEDED') {
        throw new Error(done?.error ?? done?.status ?? 'a consulta falhou');
      }
      const answer = (done.result?.summary ?? '').trim();
      if (answer) {
        await this.base.add(repository, `qa:${run.id}`, `Pergunta: ${clip(question, 120)}`, answer);
      }
      return answer;
    } finally {
      signal?.removeEventListener('abort', cancel);
    }
  }
}
