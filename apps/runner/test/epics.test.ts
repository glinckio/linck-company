import { describe, expect, it } from 'vitest';
import type { EngineJob } from '../src/engine/engine.ts';
import { FakeEngine } from '../src/engine/fake.ts';
import { FlowManager } from '../src/flow/manager.ts';
import { FlowStore } from '../src/flow/store.ts';
import type { PullRequestHost, PullRequestState } from '../src/github-api.ts';
import { RunManager } from '../src/manager.ts';
import { checkTasks, parseBreakdown } from '../src/plan/epics.ts';
import { PlanManager } from '../src/plan/manager.ts';
import { PlanStore } from '../src/plan/store.ts';
import type { Plan, PlanRequest } from '../src/plan/types.ts';
import { RunStore } from '../src/store.ts';
import { fakeGitHub, flowRequest, testConfig } from './helpers.ts';

const { title: _t, description: _d, ...project } = flowRequest;
const planRequest: PlanRequest = {
  ...project,
  goal: 'Lançar a v1 da loja: catálogo.',
  budgetUsd: 5,
  mode: 'epics',
};

const PLAN_ANSWER = `Um épico.

\`\`\`json
[{ "title": "Catálogo", "description": "Lista de produtos com preço." }]
\`\`\``;

// Task 1 and 2 are independent; task 3 needs task 1 merged.
const BREAKDOWN_ANSWER = `Arquitetura: módulo catalog/.

\`\`\`json
[
  { "title": "Modelo de produto", "description": "Tipo Product.", "dependsOn": [], "ui": false },
  { "title": "Página de lista", "description": "Lista visual.", "dependsOn": [], "ui": true },
  { "title": "Filtro por preço", "description": "Usa o modelo.", "dependsOn": [1], "ui": false }
]
\`\`\``;

const isPlanning = (job: EngineJob) => job.prompt.includes('# Objetivo do diretor');
const isBreakdown = (job: EngineJob) => job.prompt.includes('definir como fazer este épico');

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

async function setup(breakdown = BREAKDOWN_ANSWER) {
  const gh = fakeGitHub();
  const config = testConfig(gh);
  const runStore = new RunStore(config.dataDir);
  await runStore.load();
  const engine = new FakeEngine({
    commit: (job) => job.prompt.includes('Seu papel: implementar'),
    summary: (job) =>
      isPlanning(job)
        ? PLAN_ANSWER
        : isBreakdown(job)
          ? breakdown
          : 'Documento.\n\nVEREDITO: APROVADO',
  });
  const runs = new RunManager(config, runStore, engine);
  const flowStore = new FlowStore(config.dataDir);
  await flowStore.load();
  const host = new FakeHost();
  const flows = new FlowManager(config, flowStore, runs, host);
  const store = new PlanStore(config.dataDir);
  await store.load();
  const plans = new PlanManager(config, { store, runs, runStore, flows, flowStore, github: host });
  /** Lets every running task flow reach its PR, then ticks the plan. */
  const settle = async (id: string) => {
    let plan = (await plans.idle(id)) as Plan;
    for (const t of plan.items.flatMap((i) => i.tasks ?? [])) {
      if (t.flowId) await flows.idle(t.flowId);
    }
    await plans.tick();
    plan = (await plans.idle(id)) as Plan;
    return plan;
  };
  return { engine, flows, flowStore, plans, host, settle };
}

const taskStatuses = (p: Plan | undefined) => p?.items[0]?.tasks?.map((t) => t.status) ?? [];

describe('epics and their tasks (ADR-0023)', () => {
  it('parses and checks the tech lead breakdown', () => {
    const parsed = parseBreakdown(BREAKDOWN_ANSWER);
    expect(parsed.ok && parsed.document).toBe('Arquitetura: módulo catalog/.');
    expect(parsed.ok && parsed.tasks.map((t) => t.dependsOn)).toEqual([[], [], [1]]);
    expect(parsed.ok && parsed.tasks[1]?.ui).toBe(true);
    expect(parseBreakdown('sem json')).toEqual({
      ok: false,
      error: 'o Tech Lead não entregou a lista de tarefas',
    });
    // Dependencies only point back: forward or self links are dropped.
    const checked = checkTasks([
      { title: 'A', description: 'a', dependsOn: [1, 2] },
      { title: 'B', description: 'b', dependsOn: [1, 2, 3] },
    ]);
    expect(checked.ok && checked.tasks.map((t) => t.dependsOn)).toEqual([[], [1]]);
    expect(checkTasks([])).toEqual({ ok: false, error: 'o épico ficou sem tarefas' });
  });

  it('breaks the epic, waits for its approval, and runs independent tasks without waiting for merges', async () => {
    const { plans, flowStore, host, settle, engine } = await setup();
    const started = await plans.start(planRequest);
    let plan = (await plans.idle(started.id)) as Plan;
    expect(plan.status).toBe('AWAITING_APPROVAL');

    plan = (await plans.approve(started.id)) as Plan;
    plan = (await plans.idle(started.id)) as Plan;
    const epic = plan.items[0];
    expect(epic?.status).toBe('AWAITING_APPROVAL');
    expect(epic?.breakdown?.at(-1)?.document).toBe('Arquitetura: módulo catalog/.');
    expect(epic?.tasks?.map((t) => t.title)).toEqual([
      'Modelo de produto',
      'Página de lista',
      'Filtro por preço',
    ]);
    expect(epic?.tasks?.[0]?.assignee?.agentName).toBe(
      flowRequest.team.FULLSTACK_DEVELOPER?.agentName,
    );
    // The tech lead only read.
    const lead = engine.jobs.find(isBreakdown);
    expect(lead?.allowedTools).not.toContain('Edit');
    // Nothing runs before the epic is approved.
    await plans.tick();
    expect(taskStatuses(await plans.idle(started.id))).toEqual(['PENDING', 'PENDING', 'PENDING']);

    plan = (await plans.approveEpic(started.id, epic?.id ?? '')) as Plan;
    expect(plan.items[0]?.status).toBe('IN_PROGRESS');
    expect(taskStatuses(plan)).toEqual(['IN_PROGRESS', 'PENDING', 'PENDING']);
    // The task flow starts approved, with the epic's architecture, and no approval stop.
    const flow1 = flowStore.get(plan.items[0]?.tasks?.[0]?.flowId ?? '');
    expect(flow1?.request.epic?.architecture).toBe('Arquitetura: módulo catalog/.');
    expect(flow1?.approvedAt).not.toBeNull();

    // Task 1 opens PR #1; task 2 is independent and starts while #1 waits for merge.
    plan = await settle(started.id);
    expect(taskStatuses(plan)).toEqual(['WAITING_MERGE', 'IN_PROGRESS', 'PENDING']);
    expect(plan.items[0]?.tasks?.[0]?.pullRequestUrl).toBe('https://github.com/acme/loja/pull/1');
    expect(plan.items[0]?.tasks?.[0]?.pullRequestNumber).toBe(1);

    // Task 2 opens PR #2; task 3 needs task 1 merged, so it waits.
    plan = await settle(started.id);
    expect(taskStatuses(plan)).toEqual(['WAITING_MERGE', 'WAITING_MERGE', 'PENDING']);
    expect(plan.items[0]?.tasks?.[1]?.pullRequestNumber).toBe(2);
    expect(flowStore.get(plan.items[0]?.tasks?.[1]?.flowId ?? '')?.request.epic?.design).toBe(true);

    host.states.set(1, 'MERGED');
    plan = await settle(started.id);
    expect(taskStatuses(plan)).toEqual(['DONE', 'WAITING_MERGE', 'IN_PROGRESS']);

    plan = await settle(started.id);
    host.states.set(2, 'MERGED');
    host.states.set(3, 'MERGED');
    plan = await settle(started.id);
    expect(taskStatuses(plan)).toEqual(['DONE', 'DONE', 'DONE']);
    expect(plan.items[0]?.status).toBe('DONE');
    expect(plan.status).toBe('SUCCEEDED');
  });

  it('lets the director edit the tasks or ask the tech lead for another breakdown', async () => {
    const { plans, engine } = await setup();
    const started = await plans.start(planRequest);
    await plans.idle(started.id);
    await plans.approve(started.id);
    let plan = (await plans.idle(started.id)) as Plan;
    const itemId = plan.items[0]?.id ?? '';

    await plans.reviseEpic(started.id, itemId, 'Junte as tarefas 1 e 3.');
    plan = (await plans.idle(started.id)) as Plan;
    expect(plan.items[0]?.status).toBe('AWAITING_APPROVAL');
    expect(plan.items[0]?.breakdown).toHaveLength(2);
    expect(engine.jobs.filter(isBreakdown).at(-1)?.prompt).toContain('Junte as tarefas 1 e 3.');

    expect(await plans.approveEpic(started.id, itemId, [])).toEqual({
      error: 'o épico ficou sem tarefas',
    });
    expect(await plans.approveEpic(started.id, 'item_nope')).toBe('EPIC_NOT_FOUND');
    plan = (await plans.approveEpic(started.id, itemId, [
      { title: 'Tudo junto', description: 'Modelo e filtro.', dependsOn: [] },
    ])) as Plan;
    expect(plan.items[0]?.tasks?.map((t) => t.title)).toEqual(['Tudo junto']);
    expect(taskStatuses(plan)).toEqual(['IN_PROGRESS']);
    expect(await plans.approveEpic(started.id, itemId)).toBe('EPIC_NOT_AWAITING');
  });

  it('pauses when the tech lead answers without tasks', async () => {
    const { plans } = await setup('Só texto, sem lista.');
    const started = await plans.start(planRequest);
    await plans.idle(started.id);
    await plans.approve(started.id);
    const plan = (await plans.idle(started.id)) as Plan;
    expect(plan.status).toBe('PAUSED');
    expect(plan.error).toBe('o Tech Lead não entregou a lista de tarefas');
  });

  it('pauses on a task PR closed without merge', async () => {
    const { plans, host, settle } = await setup();
    const started = await plans.start(planRequest);
    await plans.idle(started.id);
    await plans.approve(started.id);
    let plan = (await plans.idle(started.id)) as Plan;
    await plans.approveEpic(started.id, plan.items[0]?.id ?? '');
    plan = await settle(started.id);
    host.states.set(1, 'CLOSED');
    plan = await settle(started.id);
    expect(plan.status).toBe('PAUSED');
    expect(plan.error).toBe('o PR #1 ("Modelo de produto") foi fechado sem merge');
    plan = (await plans.retry(started.id)) as Plan;
    plan = (await plans.idle(started.id)) as Plan;
    expect(plan.status).toBe('RUNNING');
    expect(plan.items[0]?.tasks?.[0]?.status).not.toBe('WAITING_MERGE');
  });
});
