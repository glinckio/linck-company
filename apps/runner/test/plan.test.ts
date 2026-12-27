import { describe, expect, it } from 'vitest';
import type { EngineJob } from '../src/engine/engine.ts';
import { FakeEngine } from '../src/engine/fake.ts';
import { FlowManager } from '../src/flow/manager.ts';
import { FlowStore } from '../src/flow/store.ts';
import type { PullRequestHost, PullRequestState } from '../src/github-api.ts';
import { RunManager } from '../src/manager.ts';
import { PlanManager } from '../src/plan/manager.ts';
import { parsePlan, stepTask } from '../src/plan/roles.ts';
import { PlanStore } from '../src/plan/store.ts';
import type { Plan, PlanRequest } from '../src/plan/types.ts';
import { validatePlanRequest } from '../src/plan/validate.ts';
import { RunStore } from '../src/store.ts';
import { fakeGitHub, flowRequest, testConfig } from './helpers.ts';

const { title: _t, description: _d, ...project } = flowRequest;
const planRequest: PlanRequest = {
  ...project,
  goal: 'Lançar a v1 da loja: catálogo e carrinho.',
  budgetUsd: 5,
};

const PLAN_ANSWER = `Plano em duas etapas.

\`\`\`json
[
  { "title": "Catálogo", "description": "Lista de produtos com preço." },
  { "title": "Carrinho", "description": "Adicionar e remover itens." }
]
\`\`\``;

const isPlanning = (job: EngineJob) => job.prompt.includes('# Objetivo do diretor');

/** GitHub stand-in: PR numbers grow; the test decides when each one is merged. */
class FakeHost implements PullRequestHost {
  private next = 1;
  states = new Map<number, PullRequestState>();
  async defaultBranch() {
    return 'main';
  }
  async open() {
    const number = this.next++;
    this.states.set(number, 'OPEN');
    return { url: `https://github.com/acme/loja/pull/${number}`, number };
  }
  async state(_repo: string, _token: string, number: number) {
    return this.states.get(number) ?? 'OPEN';
  }
}

async function setup(opts: { answer?: string } = {}) {
  const gh = fakeGitHub();
  const config = testConfig(gh);
  const runStore = new RunStore(config.dataDir);
  await runStore.load();
  const engine = new FakeEngine({
    commit: (job) => job.prompt.includes('Seu papel: implementar'),
    summary: (job) =>
      isPlanning(job) ? (opts.answer ?? PLAN_ANSWER) : 'Documento.\n\nVEREDITO: APROVADO',
  });
  const runs = new RunManager(config, runStore, engine);
  const flowStore = new FlowStore(config.dataDir);
  await flowStore.load();
  const host = new FakeHost();
  const flows = new FlowManager(config, flowStore, runs, host);
  const store = new PlanStore(config.dataDir);
  await store.load();
  const plans = new PlanManager(config, { store, runs, runStore, flows, flowStore, github: host });
  /** Approves the architecture of the step running now and lets its flow reach the PR. */
  const finishStep = async (plan: Plan, index: number) => {
    const flowId = plan.items[index]?.flowId ?? '';
    await flows.idle(flowId);
    await flows.approve(flowId);
    await flows.idle(flowId);
    await plans.tick();
    return flowId;
  };
  return { engine, flows, flowStore, plans, store, host, finishStep, dataDir: config.dataDir };
}

const statuses = (p: Plan | undefined) => p?.items.map((i) => i.status) ?? [];

describe('project plans (ADR-0016)', () => {
  it('plans, waits for approval, then runs each step only after the previous PR is merged', async () => {
    const { plans, flowStore, host, finishStep, engine } = await setup();
    const started = await plans.start(planRequest);
    let plan = await plans.idle(started.id);
    expect(plan?.status).toBe('AWAITING_APPROVAL');
    expect(plan?.items.map((i) => i.title)).toEqual(['Catálogo', 'Carrinho']);
    expect(plan?.planning[0]?.document).toBe('Plano em duas etapas.');
    // The product owner only read: no branch was published.
    expect(engine.jobs[0]?.allowedTools).not.toContain('Edit');
    expect(plan?.spentUsd).toBeGreaterThan(0);

    plan = (await plans.approve(started.id)) as Plan;
    expect(statuses(plan)).toEqual(['IN_PROGRESS', 'PENDING']);
    // The step's flow still stops for the director's architecture approval.
    const flow1 = flowStore.get(plan.items[0]?.flowId ?? '');
    await finishStep(plan, 0);
    expect(flow1?.request.title).toBe('Etapa 1/2: Catálogo');
    expect(flow1?.request.description).toContain('Objetivo do plano: Lançar a v1');
    plan = await plans.idle(started.id);
    expect(statuses(plan)).toEqual(['WAITING_MERGE', 'PENDING']);
    expect(plan?.items[0]?.pullRequestNumber).toBe(1);

    // Nothing moves while the PR is open.
    await plans.tick();
    expect(statuses(await plans.idle(started.id))).toEqual(['WAITING_MERGE', 'PENDING']);

    host.states.set(1, 'MERGED');
    await plans.tick();
    plan = await plans.idle(started.id);
    expect(statuses(plan)).toEqual(['DONE', 'IN_PROGRESS']);
    expect(flowStore.get(plan?.items[1]?.flowId ?? '')?.request.description).toContain(
      '1. Catálogo (já feita)',
    );

    await finishStep(plan as Plan, 1);
    host.states.set(2, 'MERGED');
    await plans.tick();
    plan = await plans.idle(started.id);
    expect(plan?.status).toBe('SUCCEEDED');
    expect(statuses(plan)).toEqual(['DONE', 'DONE']);
  });

  it('lets the director edit the steps or ask for another plan before approving', async () => {
    const { plans, engine } = await setup();
    const started = await plans.start(planRequest);
    await plans.idle(started.id);
    const bad = await plans.editItems(started.id, [{ title: '', description: 'x' }]);
    expect(bad).toEqual({ error: 'etapa 1: título inválido' });
    const edited = (await plans.editItems(started.id, [
      { title: 'Só o catálogo', description: 'Lista de produtos.' },
    ])) as Plan;
    expect(edited.items.map((i) => i.title)).toEqual(['Só o catálogo']);

    await plans.revise(started.id, 'Inclua o checkout.');
    const plan = await plans.idle(started.id);
    expect(plan?.status).toBe('AWAITING_APPROVAL');
    expect(plan?.planning).toHaveLength(2);
    expect(engine.jobs[1]?.prompt).toContain('Inclua o checkout.');
    expect(engine.jobs[1]?.prompt).toContain('Só o catálogo');
    expect(await plans.approve('plan_nope')).toBe('NOT_FOUND');
  });

  it('pauses when a step stops, and resumes with the same flow', async () => {
    const { plans, flows, finishStep } = await setup();
    const started = await plans.start(planRequest);
    await plans.idle(started.id);
    let plan = (await plans.approve(started.id)) as Plan;
    const flowId = plan.items[0]?.flowId ?? '';
    await flows.idle(flowId);
    await flows.cancel(flowId);
    await plans.tick();
    plan = (await plans.idle(started.id)) as Plan;
    expect(plan.status).toBe('PAUSED');
    expect(plan.error).toContain('foi cancelada');

    plan = (await plans.retry(started.id)) as Plan;
    expect(plan.items[0]?.flowId).toBe(flowId);
    expect(plan.status).toBe('RUNNING');
    await finishStep(plan, 0);
    expect(statuses(await plans.idle(started.id))).toEqual(['WAITING_MERGE', 'PENDING']);
  });

  it('pauses on a PR closed without merge; retrying starts the step again', async () => {
    const { plans, host, finishStep } = await setup();
    const started = await plans.start(planRequest);
    await plans.idle(started.id);
    let plan = (await plans.approve(started.id)) as Plan;
    const first = await finishStep(plan, 0);
    host.states.set(1, 'CLOSED');
    await plans.tick();
    plan = (await plans.idle(started.id)) as Plan;
    expect(plan.status).toBe('PAUSED');
    expect(plan.error).toBe('o PR #1 foi fechado sem merge');
    plan = (await plans.retry(started.id)) as Plan;
    expect(plan.items[0]?.status).toBe('IN_PROGRESS');
    expect(plan.items[0]?.flowId).not.toBe(first);
  });

  it('pauses at the spending limit before the next step, and goes on after a raise', async () => {
    const { plans } = await setup();
    // Planning alone spends one fake run (US$ 0.02).
    const started = await plans.start({ ...planRequest, budgetUsd: 0.01 });
    await plans.idle(started.id);
    let plan = (await plans.approve(started.id)) as Plan;
    expect(plan.status).toBe('PAUSED');
    expect(plan.error).toContain('limite de US$ 0.01 atingido');
    expect(plan.items[0]?.status).toBe('PENDING');
    await plans.setBudget(started.id, 3);
    plan = (await plans.retry(started.id)) as Plan;
    expect(plan.status).toBe('RUNNING');
    expect(plan.items[0]?.status).toBe('IN_PROGRESS');
  });

  it('skips a step on request and cancels a whole plan', async () => {
    const { plans, flowStore, store, dataDir } = await setup();
    const started = await plans.start(planRequest);
    await plans.idle(started.id);
    let plan = (await plans.approve(started.id)) as Plan;
    const flowId = plan.items[0]?.flowId ?? '';
    plan = (await plans.skip(started.id)) as Plan;
    expect(flowStore.get(flowId)?.status).toBe('CANCELLED');
    expect(statuses(plan)).toEqual(['SKIPPED', 'IN_PROGRESS']);
    plan = (await plans.cancel(started.id)) as Plan;
    expect(plan.status).toBe('CANCELLED');
    // A cancelled plan is deleted, with the tasks of its steps (the director keeps no clutter).
    expect(store.get(started.id)).toBeUndefined();
    expect(flowStore.get(plan.items[1]?.flowId ?? '')).toBeUndefined();
    expect(flowStore.get(flowId)).toBeUndefined();
    expect(await plans.retry(started.id)).toBe('NOT_FOUND');
    // Nothing comes back from disk either.
    const reloaded = new PlanStore(dataDir);
    expect(await reloaded.load()).toEqual([]);
  });

  it('pauses when the product owner gives no list', async () => {
    const { plans } = await setup({ answer: 'Não sei.' });
    const started = await plans.start(planRequest);
    const plan = await plans.idle(started.id);
    expect(plan?.status).toBe('PAUSED');
    expect(plan?.error).toBe('o PO não entregou a lista de etapas');
  });
});

describe('plan parsing and validation', () => {
  it('reads the last JSON list and keeps the Markdown', () => {
    const parsed = parsePlan(PLAN_ANSWER);
    expect(parsed).toEqual({
      ok: true,
      document: 'Plano em duas etapas.',
      items: [
        { title: 'Catálogo', description: 'Lista de produtos com preço.' },
        { title: 'Carrinho', description: 'Adicionar e remover itens.' },
      ],
    });
    expect(parsePlan('```json\n{}\n```')).toEqual({
      ok: false,
      error: 'a lista de etapas está vazia',
    });
    expect(parsePlan('```json\n[oops\n```').ok).toBe(false);
    const many = JSON.stringify(
      Array.from({ length: 16 }, () => ({ title: 'a', description: 'b' })),
    );
    expect(parsePlan(`\`\`\`json\n${many}\n\`\`\``)).toEqual({
      ok: false,
      error: 'no máximo 15 etapas',
    });
  });

  it('marks the step and the done ones in the task', () => {
    const plan = {
      request: planRequest,
      items: [
        { title: 'A', description: 'a', status: 'DONE' },
        { title: 'B', description: 'b', status: 'PENDING' },
      ],
    } as Plan;
    const task = stepTask(plan, plan.items[1] as Plan['items'][number]);
    expect(task.title).toBe('Etapa 2/2: B');
    expect(task.description).toContain('1. A (já feita)\n2. B ← esta etapa');
  });

  it('validates a plan request', () => {
    const ok = validatePlanRequest({ ...planRequest });
    expect(ok.ok && ok.value).toMatchObject({ goal: planRequest.goal, budgetUsd: 5 });
    expect(ok.ok && 'title' in ok.value).toBe(false);
    expect(validatePlanRequest({ ...planRequest, goal: ' ' })).toEqual({
      ok: false,
      error: 'campo inválido: goal',
    });
    expect(validatePlanRequest({ ...planRequest, budgetUsd: 0 }).ok).toBe(false);
    expect(validatePlanRequest({ ...planRequest, budgetUsd: 5000 }).ok).toBe(false);
    expect(validatePlanRequest({ ...planRequest, testCommand: 'rm -rf /' }).ok).toBe(false);
  });
});
