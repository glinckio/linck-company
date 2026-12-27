import { randomUUID } from 'node:crypto';
import type { RunnerConfig } from '../config.ts';
import type { FlowManager } from '../flow/manager.ts';
import type { FlowStore } from '../flow/store.ts';
import { FINAL_FLOW_STATUSES } from '../flow/types.ts';
import { redact } from '../git.ts';
import type { PullRequestHost } from '../github-api.ts';
import type { RunManager } from '../manager.ts';
import type { RunStore } from '../store.ts';
import {
  BREAKDOWN_TOOLS,
  breakdownLead,
  breakdownPrompt,
  breakdownSystemPrompt,
  checkTasks,
  newTasks,
  parseBreakdown,
  ready,
  taskAssignee,
  taskBrief,
} from './epics.ts';
import {
  checkItems,
  PLANNING_TOOLS,
  parsePlan,
  planningPrompt,
  planningSystemPrompt,
  stepTask,
} from './roles.ts';
import type { PlanStore } from './store.ts';
import {
  type EpicTask,
  FINAL_PLAN_STATUSES,
  type Plan,
  type PlanItem,
  type PlanningStep,
  type PlanRequest,
} from './types.ts';

export type PlanActionError =
  | 'NOT_FOUND'
  | 'NOT_AWAITING'
  | 'FINISHED'
  | 'NOT_PAUSED'
  | 'NOTHING_TO_SKIP'
  | 'EPIC_NOT_FOUND'
  | 'EPIC_NOT_AWAITING';

const round = (n: number) => Math.round(n * 1e4) / 1e4;
const now = () => new Date().toISOString();

/**
 * Drives project plans (ADR-0016). Planning is one read-only run of the product owner; after
 * the director approves the list, each step runs as a team flow — the flow still stops for
 * the director's architecture approval — and the plan waits for the step's PR to be merged
 * before starting the next. A failed step, a PR closed without merge or the spending limit
 * pause the plan for the director. `tick()` moves every plan; the runner calls it on a timer.
 */
export class PlanManager {
  private readonly config: RunnerConfig;
  private readonly store: PlanStore;
  private readonly runs: RunManager;
  private readonly runStore: RunStore;
  private readonly flows: FlowManager;
  private readonly flowStore: FlowStore;
  private readonly github: PullRequestHost;
  private readonly planning = new Map<string, Promise<void>>();
  /** Tech lead breakdowns of epics in progress, by item id (ADR-0023). */
  private readonly breaking = new Map<string, Promise<void>>();
  private ticking: Promise<void> = Promise.resolve();
  private timer: NodeJS.Timeout | null = null;

  constructor(
    config: RunnerConfig,
    deps: {
      store: PlanStore;
      runs: RunManager;
      runStore: RunStore;
      flows: FlowManager;
      flowStore: FlowStore;
      github: PullRequestHost;
    },
  ) {
    this.config = config;
    this.store = deps.store;
    this.runs = deps.runs;
    this.runStore = deps.runStore;
    this.flows = deps.flows;
    this.flowStore = deps.flowStore;
    this.github = deps.github;
  }

  /** Checks plans every `intervalMs` (flows finishing, PRs merged). */
  startTimer(intervalMs: number): void {
    this.timer = setInterval(() => void this.tick(), intervalMs);
    this.timer.unref();
  }

  stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** After a restart, a planning run that was going on is lost: the plan pauses. */
  async recover(): Promise<number> {
    let repaired = 0;
    for (const plan of this.store.list()) {
      // Cancelled before plans were deleted on cancel: clean them up now.
      if (plan.status === 'CANCELLED') {
        await this.purge(plan);
        continue;
      }
      const epic = plan.items.find((i) => i.status === 'BREAKDOWN');
      if (epic && !FINAL_PLAN_STATUSES.includes(plan.status)) {
        for (const b of epic.breakdown ?? []) if (b.status === 'RUNNING') b.status = 'FAILED';
        await this.pause(plan, `o runner reiniciou enquanto o Tech Lead quebrava "${epic.title}"`);
        repaired += 1;
        continue;
      }
      if (plan.status !== 'PLANNING') continue;
      for (const p of plan.planning) if (p.status === 'RUNNING') p.status = 'FAILED';
      await this.pause(plan, 'o runner reiniciou durante o planejamento');
      repaired += 1;
    }
    return repaired;
  }

  async start(request: PlanRequest): Promise<Plan> {
    const at = now();
    const plan: Plan = {
      id: `plan_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`,
      request,
      status: 'PLANNING',
      items: [],
      planning: [],
      feedback: [],
      approvedAt: null,
      spentUsd: 0,
      error: null,
      createdAt: at,
      updatedAt: at,
      finishedAt: null,
    };
    await this.store.save(plan);
    this.plan(plan);
    return plan;
  }

  /** The director replaces the list of steps before approving it. */
  async editItems(id: string, raw: unknown): Promise<Plan | PlanActionError | { error: string }> {
    const plan = this.awaiting(id);
    if (typeof plan === 'string') return plan;
    const checked = checkItems(raw);
    if (!checked.ok) return { error: checked.error };
    plan.items = checked.items.map((i) => newItem(i.title, i.description));
    await this.store.save(plan);
    return plan;
  }

  async approve(id: string): Promise<Plan | PlanActionError> {
    const plan = this.awaiting(id);
    if (typeof plan === 'string') return plan;
    plan.approvedAt = now();
    plan.status = 'RUNNING';
    await this.store.save(plan);
    await this.tick();
    return plan;
  }

  /** The director asks the product owner for another plan. */
  async revise(id: string, comment: string): Promise<Plan | PlanActionError> {
    const plan = this.awaiting(id);
    if (typeof plan === 'string') return plan;
    plan.feedback.push({ at: now(), text: comment });
    plan.status = 'PLANNING';
    await this.store.save(plan);
    this.plan(plan);
    return plan;
  }

  /**
   * Resumes a paused plan: planning again if it never got a list, the step's flow again if it
   * stopped, a new flow if its PR was closed without merge. The limit is checked again.
   */
  async retry(id: string): Promise<Plan | PlanActionError> {
    const plan = this.store.get(id);
    if (!plan) return 'NOT_FOUND';
    if (plan.status !== 'PAUSED') return 'NOT_PAUSED';
    plan.error = null;
    if (!plan.approvedAt) {
      plan.status = 'PLANNING';
      await this.store.save(plan);
      this.plan(plan);
      return plan;
    }
    const item = current(plan);
    if (plan.request.mode === 'epics' && item) {
      await this.retryEpic(plan, item);
      plan.status = 'RUNNING';
      await this.store.save(plan);
      await this.tick();
      return plan;
    }
    if (item?.status === 'IN_PROGRESS' && item.flowId) {
      const flow = this.flowStore.get(item.flowId);
      if (flow && (flow.status === 'FAILED' || flow.status === 'CANCELLED')) {
        await this.flows.retry(flow.id);
      }
    } else if (item?.status === 'WAITING_MERGE') {
      const state = await this.prState(plan, item).catch(() => 'OPEN' as const);
      if (state === 'CLOSED') resetItem(item);
    }
    plan.status = 'RUNNING';
    await this.store.save(plan);
    await this.tick();
    return plan;
  }

  /** The director drops the current step (its flow is cancelled) and the plan goes on. */
  async skip(id: string): Promise<Plan | PlanActionError> {
    const plan = this.store.get(id);
    if (!plan) return 'NOT_FOUND';
    if (FINAL_PLAN_STATUSES.includes(plan.status)) return 'FINISHED';
    if (!plan.approvedAt) return 'NOTHING_TO_SKIP';
    const item = current(plan);
    if (!item) return 'NOTHING_TO_SKIP';
    if (item.flowId) await this.flows.cancel(item.flowId);
    for (const t of item.tasks ?? []) {
      if (t.status === 'IN_PROGRESS' && t.flowId) await this.flows.cancel(t.flowId);
    }
    item.status = 'SKIPPED';
    item.finishedAt = now();
    if (plan.status === 'PAUSED') {
      plan.status = 'RUNNING';
      plan.error = null;
    }
    await this.store.save(plan);
    await this.tick();
    return plan;
  }

  /** The director raises (or lowers) the spending limit. */
  async setBudget(id: string, budgetUsd: number): Promise<Plan | PlanActionError> {
    const plan = this.store.get(id);
    if (!plan) return 'NOT_FOUND';
    if (FINAL_PLAN_STATUSES.includes(plan.status)) return 'FINISHED';
    plan.request.budgetUsd = budgetUsd;
    await this.store.save(plan);
    return plan;
  }

  async cancel(id: string): Promise<Plan | PlanActionError> {
    const plan = this.store.get(id);
    if (!plan) return 'NOT_FOUND';
    if (FINAL_PLAN_STATUSES.includes(plan.status)) return 'FINISHED';
    plan.status = 'CANCELLED';
    plan.finishedAt = now();
    const running = plan.planning.find((p) => p.status === 'RUNNING');
    if (running) running.status = 'CANCELLED';
    await this.store.save(plan);
    if (running?.runId) await this.runs.cancel(running.runId);
    const item = current(plan);
    if (item?.status === 'IN_PROGRESS' && item.flowId) await this.flows.cancel(item.flowId);
    for (const t of item?.tasks ?? []) {
      if (t.status === 'IN_PROGRESS' && t.flowId) await this.flows.cancel(t.flowId);
    }
    const breaking = item?.breakdown?.find((b) => b.status === 'RUNNING');
    if (breaking) {
      breaking.status = 'CANCELLED';
      await this.store.save(plan);
      if (breaking.runId) await this.runs.cancel(breaking.runId);
    }
    // The director does not keep cancelled plans: the plan and its tasks leave the runner.
    // (Their runs stay in the ledger: the money was spent.)
    await this.purge(plan);
    return plan;
  }

  /** Deletes a plan and the team flows of its steps and tasks. */
  private async purge(plan: Plan): Promise<void> {
    const flowIds = plan.items.flatMap((i) => [
      ...(i.flowId ? [i.flowId] : []),
      ...(i.tasks ?? []).flatMap((t) => (t.flowId ? [t.flowId] : [])),
    ]);
    // No waiting for the cancelled flows: a late save of a removed record is ignored.
    for (const id of flowIds) await this.flowStore.remove(id);
    await this.store.remove(plan.id);
  }

  // --- Epics (ADR-0023) -----------------------------------------------------------------------

  /** The director approves an epic's architecture and tasks (optionally edited). */
  async approveEpic(
    id: string,
    itemId: string,
    edited?: unknown,
  ): Promise<Plan | PlanActionError | { error: string }> {
    const found = this.awaitingEpic(id, itemId);
    if (typeof found === 'string') return found;
    const { plan, item } = found;
    if (edited !== undefined) {
      const checked = checkTasks(edited);
      if (!checked.ok) return { error: checked.error };
      item.tasks = newTasks(checked.tasks, taskAssignee(plan.request.team));
    }
    item.epicApprovedAt = now();
    item.status = 'IN_PROGRESS';
    await this.store.save(plan);
    await this.tick();
    return plan;
  }

  /** The director asks the tech lead for another breakdown. */
  async reviseEpic(id: string, itemId: string, comment: string): Promise<Plan | PlanActionError> {
    const found = this.awaitingEpic(id, itemId);
    if (typeof found === 'string') return found;
    const { plan, item } = found;
    item.feedback = [...(item.feedback ?? []), { at: now(), text: comment }];
    item.status = 'BREAKDOWN';
    await this.store.save(plan);
    this.breakEpic(plan, item);
    return plan;
  }

  private awaitingEpic(id: string, itemId: string) {
    const plan = this.store.get(id);
    if (!plan) return 'NOT_FOUND' as const;
    if (FINAL_PLAN_STATUSES.includes(plan.status)) return 'FINISHED' as const;
    const item = plan.items.find((i) => i.id === itemId);
    if (!item) return 'EPIC_NOT_FOUND' as const;
    if (item.status !== 'AWAITING_APPROVAL') return 'EPIC_NOT_AWAITING' as const;
    return { plan, item };
  }

  private async retryEpic(plan: Plan, item: PlanItem): Promise<void> {
    if (item.status === 'BREAKDOWN' && !this.breaking.has(item.id)) {
      item.status = 'PENDING';
      return;
    }
    for (const t of item.tasks ?? []) {
      if (t.status === 'IN_PROGRESS' && t.flowId) {
        const flow = this.flowStore.get(t.flowId);
        if (flow && (flow.status === 'FAILED' || flow.status === 'CANCELLED')) {
          await this.flows.retry(flow.id);
        }
      } else if (t.status === 'WAITING_MERGE') {
        const state = await this.taskPrState(plan, t).catch(() => 'OPEN' as const);
        if (state === 'CLOSED') resetTask(t);
      }
    }
  }

  /** One tick of an epics plan: the current epic's breakdown, approval and tasks. */
  private async advanceEpics(plan: Plan): Promise<void> {
    for (let guard = 0; guard <= plan.items.length; guard += 1) {
      const item = current(plan);
      if (!item) {
        plan.status = 'SUCCEEDED';
        plan.error = null;
        plan.finishedAt = now();
        await this.store.save(plan);
        return;
      }
      if (item.status === 'BREAKDOWN' || item.status === 'AWAITING_APPROVAL') {
        return this.save(plan);
      }
      if (plan.status === 'PAUSED') {
        // The director may have retried a task's flow himself: the plan follows it.
        const moving = (item.tasks ?? []).some((t) => {
          const f = t.status === 'IN_PROGRESS' && t.flowId ? this.flowStore.get(t.flowId) : null;
          return f && !FINAL_FLOW_STATUSES.includes(f.status);
        });
        if (!moving) return this.save(plan);
        plan.status = 'RUNNING';
        plan.error = null;
      }
      if (item.status === 'PENDING') {
        if (plan.spentUsd >= plan.request.budgetUsd) return this.overBudget(plan);
        item.status = 'BREAKDOWN';
        item.startedAt = item.startedAt ?? now();
        await this.store.save(plan);
        this.breakEpic(plan, item);
        return;
      }
      // IN_PROGRESS: move the tasks.
      const tasks = item.tasks ?? [];
      let busy = false;
      for (const t of tasks) {
        if (t.status === 'IN_PROGRESS') {
          const flow = t.flowId ? this.flowStore.get(t.flowId) : undefined;
          if (!flow) return this.pause(plan, `a tarefa "${t.title}" sumiu do runner`);
          if (flow.status === 'SUCCEEDED') {
            t.status = 'WAITING_MERGE';
            t.pullRequestUrl = flow.pullRequestUrl;
            t.pullRequestNumber = prNumber(flow.pullRequestUrl);
          } else if (FINAL_FLOW_STATUSES.includes(flow.status)) {
            const why = flow.status === 'CANCELLED' ? 'foi cancelada' : stopped(flow.error);
            return this.pause(plan, `a tarefa "${t.title}" ${why}`.trim());
          } else busy = true;
        }
        if (t.status === 'WAITING_MERGE') {
          const state = await this.taskPrState(plan, t);
          if (state === 'CLOSED') {
            return this.pause(
              plan,
              `o PR #${t.pullRequestNumber} ("${t.title}") foi fechado sem merge`,
            );
          }
          if (state === 'MERGED') {
            t.status = 'DONE';
            t.finishedAt = now();
          }
        }
      }
      if (tasks.every((t) => t.status === 'DONE' || t.status === 'SKIPPED')) {
        item.status = 'DONE';
        item.finishedAt = now();
        continue;
      }
      // One task at a time (one developer); the next one only needs its dependencies merged.
      if (busy) return this.save(plan);
      const next = tasks.find((t) => t.status === 'PENDING' && ready(t, tasks));
      if (!next) return this.save(plan);
      if (plan.spentUsd >= plan.request.budgetUsd) return this.overBudget(plan);
      await this.startTask(plan, item, next);
      return this.save(plan);
    }
  }

  private async startTask(plan: Plan, item: PlanItem, task: EpicTask): Promise<void> {
    const r = plan.request;
    const brief = taskBrief(plan, item, task);
    const architecture = item.breakdown?.findLast((b) => b.status === 'DONE')?.document ?? '';
    const flow = await this.flows.start({
      floorId: r.floorId,
      repository: r.repository,
      projectId: r.projectId,
      projectName: r.projectName,
      title: brief.title,
      description: brief.description,
      team: r.team,
      ...(r.pipeline ? { pipeline: r.pipeline } : {}),
      ...(r.baseBranch ? { baseBranch: r.baseBranch } : {}),
      ...(r.setupCommand ? { setupCommand: r.setupCommand } : {}),
      ...(r.testCommand ? { testCommand: r.testCommand } : {}),
      epic: {
        planId: plan.id,
        itemId: item.id,
        taskId: task.id,
        title: item.title,
        requirements: `${item.title}\n\n${item.description}\n\n### Esta tarefa\n\n${task.title}\n\n${task.description}`,
        architecture,
        design: task.ui,
      },
    });
    task.status = 'IN_PROGRESS';
    task.flowId = flow.id;
    task.startedAt = now();
  }

  private overBudget(plan: Plan): Promise<void> {
    return this.pause(
      plan,
      `limite de US$ ${plan.request.budgetUsd.toFixed(2)} atingido (gasto estimado US$ ${plan.spentUsd.toFixed(2)})`,
    );
  }

  private async taskPrState(plan: Plan, task: EpicTask) {
    const token = this.config.githubTokens[plan.request.floorId];
    if (!token) throw new Error('sem token do GitHub para este andar');
    if (!task.pullRequestNumber) throw new Error(`a tarefa "${task.title}" não tem PR`);
    return this.github.state(plan.request.repository, token, task.pullRequestNumber);
  }

  /** Runs the tech lead to write the epic's architecture and tasks. */
  private breakEpic(plan: Plan, item: PlanItem): void {
    const job = this.runBreakdown(plan, item)
      .catch(async (e: unknown) => {
        if (item.status !== 'BREAKDOWN') return;
        const token = this.config.githubTokens[plan.request.floorId];
        await this.pause(plan, redact(e instanceof Error ? e.message : String(e), token));
      })
      .finally(() => this.breaking.delete(item.id));
    this.breaking.set(item.id, job);
  }

  private async runBreakdown(plan: Plan, item: PlanItem): Promise<void> {
    const lead = breakdownLead(plan.request.team);
    if (!lead) return this.pause(plan, 'a equipe não tem Tech Lead para quebrar o épico');
    const step: PlanningStep = {
      runId: null,
      agentName: lead.member.agentName,
      status: 'RUNNING',
      startedAt: now(),
      finishedAt: null,
      document: null,
    };
    item.breakdown = [...(item.breakdown ?? []), step];
    await this.store.save(plan);
    const run = await this.runs.submit({
      floorId: plan.request.floorId,
      repository: plan.request.repository,
      employeeId: lead.member.employeeId,
      agentName: lead.member.agentName,
      role: lead.role,
      label: `Quebrando o épico "${item.title}"`.slice(0, 120),
      prompt: breakdownPrompt(plan, item),
      systemPrompt: breakdownSystemPrompt(lead.member.agentName),
      allowedTools: BREAKDOWN_TOOLS,
      ...(plan.request.baseBranch ? { baseBranch: plan.request.baseBranch } : {}),
      push: false,
    });
    step.runId = run.id;
    await this.store.save(plan);
    const done = await this.runs.waitFinal(run.id);
    step.finishedAt = now();
    plan.spentUsd = this.spent(plan);
    if (item.status !== 'BREAKDOWN' || FINAL_PLAN_STATUSES.includes(plan.status)) {
      if (step.status === 'RUNNING') step.status = 'CANCELLED';
      await this.store.save(plan);
      return;
    }
    if (done?.status !== 'SUCCEEDED') {
      step.status = done?.status === 'CANCELLED' ? 'CANCELLED' : 'FAILED';
      return this.pause(
        plan,
        `${lead.member.agentName} não terminou o épico "${item.title}": ${done?.error ?? done?.status ?? 'execução perdida'}`,
      );
    }
    const parsed = parseBreakdown(done.result?.summary ?? '');
    step.status = 'DONE';
    if (!parsed.ok) {
      step.document = done.result?.summary ?? null;
      return this.pause(plan, parsed.error);
    }
    step.document = parsed.document;
    item.tasks = newTasks(parsed.tasks, taskAssignee(plan.request.team));
    item.status = 'AWAITING_APPROVAL';
    await this.store.save(plan);
  }

  /** Resolves when the plan's planning run is over. Tests. */
  async idle(id: string): Promise<Plan | undefined> {
    await this.planning.get(id);
    await Promise.all(this.breaking.values());
    await this.ticking;
    return this.store.get(id);
  }

  /** Moves every running plan one step. Serialized: a tick never overlaps another. */
  tick(): Promise<void> {
    this.ticking = this.ticking.then(() => this.tickAll()).catch(() => undefined);
    return this.ticking;
  }

  private async tickAll(): Promise<void> {
    for (const plan of this.store.list()) {
      if (plan.status !== 'RUNNING' && plan.status !== 'PAUSED') continue;
      try {
        await this.advance(plan);
      } catch (e) {
        const token = this.config.githubTokens[plan.request.floorId];
        await this.pause(plan, redact(e instanceof Error ? e.message : String(e), token));
      }
    }
  }

  private async advance(plan: Plan): Promise<void> {
    plan.spentUsd = this.spent(plan);
    if (plan.request.mode === 'epics') return this.advanceEpics(plan);
    // A loop: a merged PR lets the next step start in the same tick.
    for (let guard = 0; guard <= plan.items.length; guard += 1) {
      const item = current(plan);
      if (!item) {
        plan.status = 'SUCCEEDED';
        plan.error = null;
        plan.finishedAt = now();
        await this.store.save(plan);
        return;
      }
      if (item.status === 'IN_PROGRESS') {
        const flow = item.flowId ? this.flowStore.get(item.flowId) : undefined;
        if (!flow) return this.pause(plan, `a tarefa da etapa "${item.title}" sumiu do runner`);
        if (flow.status === 'SUCCEEDED') {
          item.status = 'WAITING_MERGE';
          item.pullRequestUrl = flow.pullRequestUrl;
          item.pullRequestNumber = prNumber(flow.pullRequestUrl);
        } else if (FINAL_FLOW_STATUSES.includes(flow.status)) {
          const why = flow.status === 'CANCELLED' ? 'foi cancelada' : stopped(flow.error);
          return this.pause(plan, `a etapa "${item.title}" ${why}`.trim());
        } else {
          // The director retried the step's flow himself: the plan follows it.
          if (plan.status === 'PAUSED') {
            plan.status = 'RUNNING';
            plan.error = null;
          }
          return this.save(plan);
        }
      }
      if (plan.status === 'PAUSED') return this.save(plan);
      if (item.status === 'WAITING_MERGE') {
        const state = await this.prState(plan, item);
        if (state === 'OPEN') return this.save(plan);
        if (state === 'CLOSED') {
          return this.pause(plan, `o PR #${item.pullRequestNumber} foi fechado sem merge`);
        }
        item.status = 'DONE';
        item.finishedAt = now();
        continue;
      }
      // PENDING: the next step starts, unless the limit is spent.
      if (plan.spentUsd >= plan.request.budgetUsd) {
        return this.pause(
          plan,
          `limite de US$ ${plan.request.budgetUsd.toFixed(2)} atingido (gasto estimado US$ ${plan.spentUsd.toFixed(2)})`,
        );
      }
      const task = stepTask(plan, item);
      const r = plan.request;
      const flow = await this.flows.start({
        floorId: r.floorId,
        repository: r.repository,
        projectId: r.projectId,
        projectName: r.projectName,
        title: task.title,
        description: task.description,
        team: r.team,
        ...(r.pipeline ? { pipeline: r.pipeline } : {}),
        ...(r.baseBranch ? { baseBranch: r.baseBranch } : {}),
        ...(r.setupCommand ? { setupCommand: r.setupCommand } : {}),
        ...(r.testCommand ? { testCommand: r.testCommand } : {}),
      });
      item.status = 'IN_PROGRESS';
      item.flowId = flow.id;
      item.startedAt = now();
      return this.save(plan);
    }
  }

  private async prState(plan: Plan, item: PlanItem) {
    const token = this.config.githubTokens[plan.request.floorId];
    if (!token) throw new Error('sem token do GitHub para este andar');
    if (!item.pullRequestNumber) throw new Error(`a etapa "${item.title}" não tem PR`);
    return this.github.state(plan.request.repository, token, item.pullRequestNumber);
  }

  /** Estimated US$ of the plan's runs: planning and every step's flow. */
  private spent(plan: Plan): number {
    const ids = plan.planning.map((p) => p.runId);
    for (const item of plan.items) {
      const flowIds = [item.flowId, ...(item.tasks ?? []).map((t) => t.flowId)];
      for (const fid of flowIds) {
        const flow = fid ? this.flowStore.get(fid) : undefined;
        for (const s of flow?.steps ?? []) ids.push(s.runId);
      }
      for (const b of item.breakdown ?? []) ids.push(b.runId);
    }
    let total = 0;
    for (const id of ids) if (id) total += this.runStore.get(id)?.result?.costUsd ?? 0;
    return round(total);
  }

  private async save(plan: Plan): Promise<void> {
    await this.store.save(plan);
  }

  private async pause(plan: Plan, error: string): Promise<void> {
    plan.status = 'PAUSED';
    plan.error = error;
    await this.store.save(plan);
  }

  private awaiting(id: string): Plan | PlanActionError {
    const plan = this.store.get(id);
    if (!plan) return 'NOT_FOUND';
    if (FINAL_PLAN_STATUSES.includes(plan.status)) return 'FINISHED';
    if (plan.status !== 'AWAITING_APPROVAL') return 'NOT_AWAITING';
    return plan;
  }

  /** Runs the product owner to write (or rewrite) the list of steps. */
  private plan(plan: Plan): void {
    const job = this.runPlanning(plan).catch(async (e: unknown) => {
      if (plan.status !== 'PLANNING') return;
      const token = this.config.githubTokens[plan.request.floorId];
      await this.pause(plan, redact(e instanceof Error ? e.message : String(e), token));
    });
    this.planning.set(plan.id, job);
  }

  private async runPlanning(plan: Plan): Promise<void> {
    const po = plan.request.team.PRODUCT_OWNER;
    const step: PlanningStep = {
      runId: null,
      agentName: po.agentName,
      status: 'RUNNING',
      startedAt: now(),
      finishedAt: null,
      document: null,
    };
    plan.planning.push(step);
    await this.store.save(plan);
    const run = await this.runs.submit({
      floorId: plan.request.floorId,
      repository: plan.request.repository,
      employeeId: po.employeeId,
      agentName: po.agentName,
      role: 'PRODUCT_OWNER',
      prompt: planningPrompt(plan),
      systemPrompt: planningSystemPrompt(plan),
      allowedTools: PLANNING_TOOLS,
      ...(plan.request.baseBranch ? { baseBranch: plan.request.baseBranch } : {}),
      push: false,
    });
    step.runId = run.id;
    await this.store.save(plan);
    const done = await this.runs.waitFinal(run.id);
    step.finishedAt = now();
    plan.spentUsd = this.spent(plan);
    if (plan.status !== 'PLANNING') {
      if (step.status === 'RUNNING') step.status = 'CANCELLED';
      await this.store.save(plan);
      return;
    }
    if (done?.status !== 'SUCCEEDED') {
      step.status = done?.status === 'CANCELLED' ? 'CANCELLED' : 'FAILED';
      await this.pause(
        plan,
        `${po.agentName} não terminou o plano: ${done?.error ?? done?.status ?? 'execução perdida'}`,
      );
      return;
    }
    const parsed = parsePlan(done.result?.summary ?? '');
    step.status = 'DONE';
    if (!parsed.ok) {
      step.document = done.result?.summary ?? null;
      await this.pause(plan, parsed.error);
      return;
    }
    step.document = parsed.document;
    plan.items = parsed.items.map((i) => newItem(i.title, i.description));
    plan.status = 'AWAITING_APPROVAL';
    plan.error = null;
    await this.store.save(plan);
  }
}

function newItem(title: string, description: string): PlanItem {
  return {
    id: `item_${randomUUID().slice(0, 8)}`,
    title,
    description,
    status: 'PENDING',
    flowId: null,
    pullRequestUrl: null,
    pullRequestNumber: null,
    startedAt: null,
    finishedAt: null,
  };
}

function resetTask(task: EpicTask): void {
  task.status = 'PENDING';
  task.flowId = null;
  task.pullRequestUrl = null;
  task.pullRequestNumber = null;
  task.startedAt = null;
}

function resetItem(item: PlanItem): void {
  item.status = 'PENDING';
  item.flowId = null;
  item.pullRequestUrl = null;
  item.pullRequestNumber = null;
  item.startedAt = null;
}

/** The step the plan is on: the first not done nor skipped. */
function current(plan: Plan): PlanItem | undefined {
  return plan.items.find((i) => i.status !== 'DONE' && i.status !== 'SKIPPED');
}

function prNumber(url: string | null): number | null {
  const n = Number(/\/pull\/(\d+)/.exec(url ?? '')?.[1]);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** "parou: …", without doubling the word when the flow's own error already says it. */
function stopped(error: string | null | undefined): string {
  const e = (error ?? '').trim();
  return /^parou\b/i.test(e) ? e : `parou: ${e}`;
}
