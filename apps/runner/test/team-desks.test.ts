import { describe, expect, it } from 'vitest';
import { ConversationGateway } from '../src/conversation/gateway.ts';
import { directorNamed, ProjectsDesk, RecruiterDesk } from '../src/conversation/team-desks.ts';
import type { TurnRequest } from '../src/conversation/validate.ts';
import { FakeEngine } from '../src/engine/fake.ts';
import { FlowStore } from '../src/flow/store.ts';
import type { Flow } from '../src/flow/types.ts';
import { KnowledgeBase } from '../src/knowledge/base.ts';
import type { Embedder } from '../src/knowledge/embeddings.ts';
import { ProjectScholar } from '../src/knowledge/scholar.ts';
import { RunManager } from '../src/manager.ts';
import { PlanStore } from '../src/plan/store.ts';
import { RunStore } from '../src/store.ts';
import { fakeGitHub, flowRequest, testConfig } from './helpers.ts';

const turn = (patch: Partial<TurnRequest> = {}): TurnRequest => ({
  profileId: 'project_manager',
  employeeId: 'emp_pm',
  agentName: 'Eduardo Santana',
  turnId: 't_1',
  text: 'Como está a Loja?',
  history: [],
  context: '',
  today: '2026-12-21',
  ...patch,
});

/** Embeds by keywords: close texts share dimensions. */
const fakeEmbedder: Embedder = {
  configured: true,
  async embed(texts) {
    const keys = ['pagamento', 'pix', 'login', 'senha', 'estoque'];
    return texts.map((t) => {
      const low = t.toLowerCase();
      return keys.map((k) => (low.includes(k) ? 1 : 0.01));
    });
  },
};

async function setup(answer = 'ok', embedder?: Embedder) {
  const gh = fakeGitHub();
  const config = testConfig(gh);
  const store = new RunStore(config.dataDir);
  await store.load();
  const engine = new FakeEngine({
    summary: (job) =>
      job.prompt.includes('Pergunta do diretor')
        ? 'O Pix fica em pagamentos.ts e usa o webhook do banco.'
        : job.prompt.includes('Estude este repositório')
          ? '## Regras de negócio\nPedido só fecha com pagamento Pix confirmado.'
          : answer,
    delayMs: 5,
  });
  const runs = new RunManager(config, store, engine);
  const flows = new FlowStore(config.dataDir);
  await flows.load();
  const plans = new PlanStore(config.dataDir);
  await plans.load();
  const knowledge = new KnowledgeBase(
    config.dataDir,
    embedder ?? { configured: false, embed: async () => [] },
  );
  await knowledge.load();
  const scholar = new ProjectScholar(knowledge, runs);
  const desk = new ProjectsDesk(flows, plans, { knowledge, scholar });
  return { config, runs, engine, flows, plans, knowledge, scholar, desk };
}

function flow(patch: Partial<Flow>): Flow {
  return {
    id: 'flow_1',
    request: { ...flowRequest, pipeline: 'product' },
    branch: 'agents/flow_1',
    status: 'RUNNING',
    phase: 'DESIGN',
    steps: [
      {
        kind: 'DESIGN',
        role: 'UI_DESIGNER',
        agentName: 'Aline Moraes',
        attempt: 1,
        status: 'RUNNING',
        runId: 'run_1',
        startedAt: '2026-12-21T10:00:00Z',
        finishedAt: null,
        document: null,
        verdict: null,
        note: null,
      },
    ],
    feedback: [],
    approvedAt: '2026-12-21T09:00:00Z',
    reworks: 0,
    commits: 0,
    pullRequestUrl: null,
    error: null,
    createdAt: '2026-12-21T08:00:00Z',
    updatedAt: '2026-12-21T10:00:00Z',
    finishedAt: null,
    ...patch,
  };
}

describe('project manager desk (ADR-0021, ADR-0022)', () => {
  it('tells the 1st floor team work, never the 2nd floor', async () => {
    const { flows, desk } = await setup();
    await flows.save(flow({}));
    await flows.save(
      flow({
        id: 'flow_2',
        request: { ...flowRequest, floorId: 'floor.2', projectName: 'Trabalho secreto' },
      }),
    );
    const ctx = await desk.context(turn());
    expect(ctx).toContain('[Loja] "Página de contato"');
    expect(ctx).toContain('design de UI/UX com Aline Moraes');
    expect(ctx).not.toContain('Trabalho secreto');
    expect(ctx).toContain('## Planos\nNenhum.');
    expect(ctx).toContain('Vazia: nenhum repositório estudado ainda.');
  });

  it('knows every repository of the 1st floor GitHub account (cached)', async () => {
    const { flows, plans } = await setup();
    let calls = 0;
    let now = 0;
    const lister = {
      async list() {
        calls += 1;
        return [
          {
            fullName: 'glinckio/loja',
            private: true,
            description: 'Loja',
            language: 'TypeScript',
            pushedAt: '2026-12-20T10:00:00Z',
          },
          {
            fullName: 'glinckio/blog',
            private: false,
            description: null,
            language: null,
            pushedAt: null,
          },
        ];
      },
    };
    const desk = new ProjectsDesk(flows, plans, {
      github: { lister, token: 'ghp_x' },
      now: () => now,
    });
    const ctx = await desk.context(turn({ text: 'quantos repositórios temos?' }));
    expect(ctx).toContain('2 no total (1 privados, 1 públicos)');
    expect(ctx).toContain('- glinckio/loja (privado, TypeScript, último push 2026-12-20): Loja');
    await desk.context(turn());
    expect(calls).toBe(1);
    now = 6 * 60_000;
    await desk.context(turn());
    expect(calls).toBe(2);
    const blind = new ProjectsDesk(flows, plans, { github: { lister, token: null } });
    expect(await blind.context(turn())).toContain('Sem token do GitHub');
  });

  it('never links a project to an existing repository the director did not name', async () => {
    const { desk } = await setup();
    const ask = {
      tipo: 'projeto',
      nome: 'Calculadora com IA',
      repositorio: 'glinckio/tip-calculator',
    };
    const [r] = await desk.apply(
      [ask],
      turn({ text: 'Cria um projeto de uma calculadora que usa IA' }),
    );
    expect(r).toMatchObject({ kind: 'rejected' });
    expect((r as { reason: string }).reason).toContain('glinckio/tip-calculator');
    const [named] = await desk.apply([ask], turn({ text: 'Usa o repositório tip calculator' }));
    expect(named).toMatchObject({
      kind: 'project_requested',
      repository: 'glinckio/tip-calculator',
    });
    const [yes] = await desk.apply(
      [ask],
      turn({
        text: 'Sim, pode ser esse',
        history: [
          { from: 'director', text: 'Cria um projeto de calculadora' },
          { from: 'agent', text: 'Achei o glinckio/tip-calculator. É esse?' },
        ],
      }),
    );
    expect(yes).toMatchObject({ kind: 'project_requested' });
    const [noRepo] = await desk.apply(
      [{ tipo: 'projeto', nome: 'Calc' }],
      turn({ text: 'cria calc' }),
    );
    expect(noRepo).toMatchObject({ kind: 'project_requested', repository: null });
  });

  it('recognises a repository the director named', () => {
    const t = (text: string) => ({ text, history: [] });
    expect(directorNamed('glinckio/loja-da-ana', t('o projeto é a loja da ana'))).toBe(true);
    expect(directorNamed('glinckio/loja-da-ana', t('projeto lojadaana'))).toBe(true);
    expect(directorNamed('glinckio/tip-calculator', t('calculadora que usa IA'))).toBe(false);
    expect(directorNamed('glinckio/tip-calculator', t('é o tip-calculator'))).toBe(true);
  });

  it('checks projects, repositories, tasks and plans; the browser carries them out', async () => {
    const { desk } = await setup();
    const r = await desk.apply(
      [
        { tipo: 'projeto', nome: '  Loja  da Ana ', cliente: 'Ana', repositorio: 'glinckio/loja' },
        { tipo: 'projeto', nome: 'X', repositorio: 'https://github.com/a/b' },
        { tipo: 'repositorio', nome: 'loja-ana', projeto: 'Loja da Ana', descricao: 'Loja' },
        { tipo: 'repositorio', nome: 'loja ana' },
        { tipo: 'tarefa', projeto: 'Loja', titulo: 'Botão', descricao: 'Botão de WhatsApp.' },
      ],
      turn(),
    );
    expect(r).toEqual([
      {
        kind: 'project_requested',
        name: 'Loja da Ana',
        client: 'Ana',
        repository: 'glinckio/loja',
        description: '',
      },
      { kind: 'rejected', reason: 'repositório inválido: https://github.com/a/b' },
      {
        kind: 'repo_requested',
        repoName: 'loja-ana',
        projectName: 'Loja da Ana',
        client: null,
        description: 'Loja',
      },
      { kind: 'rejected', reason: 'nome de repositório inválido: loja ana' },
      {
        kind: 'task_requested',
        project: 'Loja',
        title: 'Botão',
        description: 'Botão de WhatsApp.',
      },
    ]);
    const [plan, big, none, odd] = await desk.apply(
      [
        { tipo: 'plano', projeto: 'Loja', objetivo: 'Checkout completo' },
        { tipo: 'plano', projeto: 'Loja', objetivo: 'Tudo', orcamento: 5000 },
        { tipo: 'plano', projeto: 'Loja' },
        { tipo: 'escrever_codigo' },
      ],
      turn(),
    );
    expect(plan).toEqual({
      kind: 'plan_requested',
      project: 'Loja',
      goal: 'Checkout completo',
      budgetUsd: 5,
    });
    expect(big).toMatchObject({ kind: 'plan_requested', budgetUsd: 5 });
    expect(none?.kind).toBe('rejected');
    expect(odd).toEqual({ kind: 'rejected', reason: 'ação desconhecida' });
  });

  it('reads the code read-only during the turn and keeps the answer', async () => {
    const answer =
      'Vou olhar no código.\n```json\n{"acoes":[{"tipo":"consultar","repositorio":"acme/loja","pergunta":"Onde fica o Pix?"},{"tipo":"consultar","repositorio":"acme/loja","pergunta":"De novo?"}]}\n```';
    const { runs, engine, desk, knowledge } = await setup(answer);
    const gateway = new ConversationGateway(runs, { desks: { project_manager: desk } });
    const r = await gateway.turn(turn({ text: 'Onde fica o Pix na loja?' }));
    expect(r.reply).toBe(
      'Vou olhar no código. O Pix fica em pagamentos.ts e usa o webhook do banco.',
    );
    expect(r.actions.map((a) => a.kind)).toEqual(['code_answered', 'rejected']);
    const read = engine.jobs.find((j) => j.prompt.includes('Pergunta do diretor'));
    expect(read?.allowedTools).toEqual(expect.arrayContaining(['Read', 'Glob', 'Grep']));
    expect(read?.allowedTools.some((t) => /Edit|Write|commit|push/.test(t))).toBe(false);
    const hits = await knowledge.search(['acme/loja'], 'onde fica o pix');
    expect(hits[0]?.source).toMatch(/^qa:/);
  });

  it('studies a repository in the background, one at a time', async () => {
    const { desk, scholar, knowledge } = await setup();
    const [first, again, bad] = await desk.apply(
      [
        { tipo: 'estudar', repositorio: 'acme/loja' },
        { tipo: 'estudar', repositorio: 'acme/loja' },
        { tipo: 'estudar', repositorio: 'nada' },
      ],
      turn(),
    );
    expect(first).toEqual({ kind: 'study_started', repository: 'acme/loja' });
    expect(again?.kind).toBe('rejected');
    expect(bad?.kind).toBe('rejected');
    await scholar.idle('acme/loja');
    expect(knowledge.stats('acme/loja').studied).toBe(true);
    const ctx = await desk.context(turn({ text: 'Quando o pedido fecha? Pix?' }));
    expect(ctx).toContain('acme/loja: 1 trechos, repositório estudado');
    expect(ctx).toContain('Pedido só fecha com pagamento Pix confirmado.');
  });
});

describe('knowledge base (ADR-0022)', () => {
  it('finds by meaning, replaces a source and falls back to words', async () => {
    const { knowledge, scholar } = await setup('ok', fakeEmbedder);
    await knowledge.add(
      'acme/loja',
      'flow:1',
      'Tarefa: Login',
      '## Requisitos\nLogin com senha forte.',
    );
    await knowledge.add('acme/loja', 'flow:2', 'Tarefa: Pix', '## Requisitos\nPagamento por Pix.');
    await knowledge.add('acme/blog', 'flow:3', 'Tarefa: Estoque', 'Controle de estoque.');
    const [top] = await knowledge.search(['acme/loja'], 'como funciona o pagamento?');
    expect(top?.source).toBe('flow:2');
    expect(await knowledge.search(['acme/loja'], 'estoque')).toHaveLength(0);
    await knowledge.add('acme/loja', 'flow:2', 'Tarefa: Pix', 'Pagamento por Pix e boleto.');
    expect(knowledge.stats('acme/loja').chunks).toBe(2);

    // A finished task is learned with its documents and PR.
    await scholar.learnFlow(
      flow({
        id: 'flow_9',
        status: 'SUCCEEDED',
        pullRequestUrl: 'https://github.com/acme/loja/pull/3',
        steps: [
          {
            ...(flow({}).steps[0] as Flow['steps'][number]),
            kind: 'REQUIREMENTS',
            status: 'DONE',
            document: 'Contato com e-mail.',
          },
        ],
      }),
    );
    const lexical = await knowledge.search(['acme/loja'], 'Página de contato');
    expect(lexical.some((h) => h.source === 'flow:flow_9')).toBe(true);
  });
});

describe('recruiter desk (ADR-0022)', () => {
  it('only opens job positions; projects are with the project manager', async () => {
    const desk = new RecruiterDesk();
    expect(await desk.context()).toBe('');
    const r = await desk.apply([
      {
        tipo: 'vaga',
        cargo: 'frontend_developer',
        senioridade: 'senior',
        habilidades: ['React', ' ', 'x'.repeat(40)],
      },
      { tipo: 'vaga', cargo: 'QA_ENGINEER' },
      { tipo: 'vaga' },
      { tipo: 'projeto', nome: 'Loja' },
    ]);
    expect(r).toEqual([
      {
        kind: 'position_requested',
        role: 'FRONTEND_DEVELOPER',
        seniority: 'SENIOR',
        skills: ['React'],
      },
      { kind: 'position_requested', role: 'QA_ENGINEER', seniority: 'MID', skills: [] },
      { kind: 'rejected', reason: 'vaga sem cargo' },
      { kind: 'rejected', reason: 'o RH só abre vagas; projetos são com o gerente de projetos' },
    ]);
  });
});
