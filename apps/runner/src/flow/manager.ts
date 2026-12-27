import { randomUUID } from 'node:crypto';
import type { RunnerConfig } from '../config.ts';
import { redact } from '../git.ts';
import type { PullRequestHost } from '../github-api.ts';
import type { RunManager } from '../manager.ts';
import {
  afterApproval,
  epicStart,
  nextPhase,
  reworkOf,
  roleFor,
  VERDICT_KINDS,
  type WorkKind,
} from './pipeline.ts';
import {
  MAX_REWORKS,
  promptFor,
  pullRequestBody,
  readVerdict,
  systemPromptFor,
  toolsFor,
} from './roles.ts';
import type { FlowStore } from './store.ts';
import {
  FINAL_FLOW_STATUSES,
  type Flow,
  type FlowRequest,
  type FlowStatus,
  type FlowStep,
  type StepKind,
} from './types.ts';

const FLOOR_NAME: Record<string, string> = {
  'floor.1': '1º andar · Pessoal',
  'floor.2': '2º andar · Trabalho',
};

export type FlowActionError = 'NOT_FOUND' | 'NOT_AWAITING' | 'FINISHED' | 'NOT_RETRYABLE';

/**
 * Drives each task through the spec's flow (ADR-0014, stage 3). Every role is one run of
 * the RunManager on the same `agents/flow-*` branch; the flow stops at the architecture for
 * the director, sends rejected work back to the developer at most twice, and ends with a
 * pull request. State lives on disk, so a flow waiting for approval survives restarts.
 */
export class FlowManager {
  private readonly config: RunnerConfig;
  private readonly store: FlowStore;
  private readonly runs: RunManager;
  private readonly github: PullRequestHost;
  private readonly driving = new Map<string, Promise<void>>();
  /** Called after a flow reaches a final status (the knowledge base learns from it). */
  private readonly finished: Array<(flow: Flow) => void | Promise<void>> = [];

  constructor(config: RunnerConfig, store: FlowStore, runs: RunManager, github: PullRequestHost) {
    this.config = config;
    this.store = store;
    this.runs = runs;
    this.github = github;
  }

  /** After a restart, a flow that was mid-step cannot continue: it is closed as failed. */
  async recover(): Promise<number> {
    let repaired = 0;
    for (const flow of this.store.list()) {
      if (flow.status !== 'RUNNING') continue;
      for (const step of flow.steps) if (step.status === 'RUNNING') step.status = 'FAILED';
      await this.end(flow, 'FAILED', 'o runner reiniciou no meio do fluxo');
      repaired += 1;
    }
    return repaired;
  }

  async start(request: FlowRequest): Promise<Flow> {
    const id = `flow_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const flow: Flow = {
      id,
      request,
      branch: `agents/${id}`,
      status: 'RUNNING',
      // An epic's task starts after the requirements and the approved architecture.
      phase: request.epic
        ? epicStart(request.pipeline ?? 'classic', request.epic.design)
        : 'REQUIREMENTS',
      steps: [],
      feedback: [],
      approvedAt: request.epic ? now : null,
      reworks: 0,
      commits: 0,
      pullRequestUrl: null,
      error: null,
      createdAt: now,
      updatedAt: now,
      finishedAt: null,
    };
    await this.store.save(flow);
    this.drive(flow);
    return flow;
  }

  /** The director approves the architecture: the flow goes on to the tech lead. */
  async approve(id: string): Promise<Flow | FlowActionError> {
    const flow = this.waiting(id);
    if (typeof flow === 'string') return flow;
    flow.approvedAt = new Date().toISOString();
    flow.phase = afterApproval(flow.request.pipeline ?? 'classic');
    flow.status = 'RUNNING';
    await this.store.save(flow);
    this.drive(flow);
    return flow;
  }

  /** The director asks the architect for changes. */
  async revise(id: string, comment: string): Promise<Flow | FlowActionError> {
    const flow = this.waiting(id);
    if (typeof flow === 'string') return flow;
    flow.feedback.push({ at: new Date().toISOString(), text: comment });
    flow.phase = 'ARCHITECTURE';
    flow.status = 'RUNNING';
    await this.store.save(flow);
    this.drive(flow);
    return flow;
  }

  /**
   * The director tries a stopped flow again (after fixing a token, say). It resumes at the step
   * that stopped and keeps every document already done. Work rejected three times gets a new
   * round with the developer; a missing commit sends it back to the developer too.
   */
  async retry(id: string): Promise<Flow | FlowActionError> {
    const flow = this.store.get(id);
    if (!flow) return 'NOT_FOUND';
    if (flow.status !== 'FAILED' && flow.status !== 'CANCELLED') return 'NOT_RETRYABLE';
    if (this.driving.has(flow.id)) await this.idle(flow.id);
    const last = flow.steps.at(-1);
    const rejected =
      VERDICT_KINDS.includes(flow.phase as WorkKind) &&
      last?.status === 'DONE' &&
      last.verdict === 'CHANGES';
    if (rejected) {
      flow.phase = reworkOf(flow.phase as WorkKind);
      flow.reworks = 0;
    } else if (flow.phase === 'PULL_REQUEST' && flow.commits === 0) {
      flow.phase = 'IMPLEMENTATION';
      flow.reworks = 0;
    }
    flow.error = null;
    flow.finishedAt = null;
    if (flow.phase === 'AWAITING_APPROVAL') {
      flow.status = 'AWAITING_APPROVAL';
      await this.store.save(flow);
      return flow;
    }
    flow.status = 'RUNNING';
    await this.store.save(flow);
    this.drive(flow);
    return flow;
  }

  async cancel(id: string): Promise<Flow | FlowActionError> {
    const flow = this.store.get(id);
    if (!flow) return 'NOT_FOUND';
    if (FINAL_FLOW_STATUSES.includes(flow.status)) return 'FINISHED';
    const running = flow.steps.find((s) => s.status === 'RUNNING');
    await this.end(flow, 'CANCELLED', null);
    if (running?.runId) await this.runs.cancel(running.runId);
    return flow;
  }

  /** Resolves when the flow stops moving (waiting for the director or finished). Tests. */
  async idle(id: string): Promise<Flow | undefined> {
    let current = this.driving.get(id);
    while (current) {
      await current;
      const next = this.driving.get(id);
      if (next === current) break;
      current = next;
    }
    return this.store.get(id);
  }

  private waiting(id: string): Flow | FlowActionError {
    const flow = this.store.get(id);
    if (!flow) return 'NOT_FOUND';
    if (FINAL_FLOW_STATUSES.includes(flow.status)) return 'FINISHED';
    if (flow.status !== 'AWAITING_APPROVAL') return 'NOT_AWAITING';
    return flow;
  }

  private drive(flow: Flow): void {
    const previous = this.driving.get(flow.id) ?? Promise.resolve();
    const next = previous
      .then(() => this.loop(flow))
      .catch(async (e: unknown) => {
        const token = this.config.githubTokens[flow.request.floorId];
        if (!FINAL_FLOW_STATUSES.includes(flow.status)) {
          await this.end(flow, 'FAILED', redact(e instanceof Error ? e.message : String(e), token));
        }
      });
    this.driving.set(flow.id, next);
  }

  private async loop(flow: Flow): Promise<void> {
    const pipeline = flow.request.pipeline ?? 'classic';
    while (flow.status === 'RUNNING') {
      const phase = flow.phase;
      if (phase === 'PULL_REQUEST') {
        await this.openPullRequest(flow);
      } else if (phase === 'AWAITING_APPROVAL' || phase === 'DONE') {
        return;
      } else if (VERDICT_KINDS.includes(phase)) {
        const step = await this.step(flow, phase);
        if (step) {
          if (step.verdict === 'APPROVED') {
            flow.phase = nextPhase(pipeline, phase);
            // An approved design starts the code with a fresh rework budget.
            if (phase === 'DESIGN_REVIEW') flow.reworks = 0;
          } else if (flow.reworks >= MAX_REWORKS) {
            await this.end(
              flow,
              'FAILED',
              `parou: o trabalho foi reprovado ${MAX_REWORKS + 1} vezes; o diretor decide o que fazer`,
            );
          } else {
            flow.reworks += 1;
            flow.phase = reworkOf(phase);
          }
        }
      } else if (await this.step(flow, phase)) {
        flow.phase = nextPhase(pipeline, phase);
        if (flow.phase === 'AWAITING_APPROVAL') flow.status = 'AWAITING_APPROVAL';
      }
      if (flow.status !== 'RUNNING' && flow.status !== 'AWAITING_APPROVAL') return;
      await this.store.save(flow);
    }
  }

  /** Runs one role. Returns the finished step, or null when the flow ended (fail/cancel). */
  private async step(
    flow: Flow,
    kind: Exclude<StepKind, 'PULL_REQUEST'>,
  ): Promise<FlowStep | null> {
    const role = roleFor(flow.request.pipeline ?? 'classic', kind);
    const member = flow.request.team[role];
    if (!member) {
      await this.end(flow, 'FAILED', `a equipe não tem ${role} para a etapa ${kind}`);
      return null;
    }
    const step: FlowStep = {
      kind,
      role,
      agentName: member.agentName,
      attempt: flow.steps.filter((s) => s.kind === kind).length + 1,
      status: 'RUNNING',
      runId: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      document: null,
      verdict: null,
      note: null,
    };
    flow.steps.push(step);
    await this.store.save(flow);

    const run = await this.runs.submit({
      floorId: flow.request.floorId,
      repository: flow.request.repository,
      employeeId: member.employeeId,
      agentName: member.agentName,
      role,
      prompt: promptFor(kind, flow),
      systemPrompt: systemPromptFor(role, flow),
      allowedTools: toolsFor(role, flow, kind),
      branch: flow.branch,
      ...(flow.request.baseBranch ? { baseBranch: flow.request.baseBranch } : {}),
      push: kind === 'IMPLEMENTATION',
    });
    step.runId = run.id;
    await this.store.save(flow);

    const done = await this.runs.waitFinal(run.id);
    step.finishedAt = new Date().toISOString();
    if (flow.status === 'CANCELLED') {
      step.status = 'CANCELLED';
      await this.store.save(flow);
      return null;
    }
    if (done?.status !== 'SUCCEEDED') {
      step.status = done?.status === 'CANCELLED' ? 'CANCELLED' : 'FAILED';
      step.note = done?.error ?? done?.status ?? 'execução perdida';
      await this.end(
        flow,
        step.status === 'CANCELLED' ? 'CANCELLED' : 'FAILED',
        step.status === 'CANCELLED' ? null : `${member.agentName} não terminou: ${step.note}`,
      );
      return null;
    }
    step.status = 'DONE';
    step.document = done.result?.summary ?? '';
    if (kind === 'IMPLEMENTATION') {
      flow.commits += done.result?.commits ?? 0;
      step.note = `${done.result?.commits ?? 0} commit(s)`;
    }
    if (VERDICT_KINDS.includes(kind)) step.verdict = readVerdict(step.document);
    return step;
  }

  private async openPullRequest(flow: Flow): Promise<void> {
    if (flow.commits === 0) {
      await this.end(flow, 'FAILED', 'o Dev não fez nenhum commit: não há o que mandar no PR');
      return;
    }
    const token = this.config.githubTokens[flow.request.floorId];
    if (!token) {
      await this.end(flow, 'FAILED', 'sem token do GitHub para este andar');
      return;
    }
    const step: FlowStep = {
      kind: 'PULL_REQUEST',
      role: null,
      agentName: null,
      attempt: 1,
      status: 'RUNNING',
      runId: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      document: null,
      verdict: null,
      note: null,
    };
    flow.steps.push(step);
    await this.store.save(flow);
    const base =
      flow.request.baseBranch ?? (await this.github.defaultBranch(flow.request.repository, token));
    const pr = await this.github.open(flow.request.repository, token, {
      title: `[Agentes] ${flow.request.title}`,
      head: flow.branch,
      base,
      body: pullRequestBody(flow, FLOOR_NAME[flow.request.floorId] ?? flow.request.floorId),
    });
    step.status = 'DONE';
    step.finishedAt = new Date().toISOString();
    step.note = `#${pr.number}`;
    flow.pullRequestUrl = pr.url;
    flow.phase = 'DONE';
    await this.end(flow, 'SUCCEEDED', null);
  }

  private async end(flow: Flow, status: FlowStatus, error: string | null): Promise<void> {
    flow.status = status;
    flow.error = error;
    flow.finishedAt = new Date().toISOString();
    if (status !== 'SUCCEEDED') {
      const closed = status === 'CANCELLED' ? 'CANCELLED' : 'FAILED';
      for (const s of flow.steps) if (s.status === 'RUNNING') s.status = closed;
    }
    await this.store.save(flow);
    for (const listener of this.finished) {
      // A listener never breaks the flow.
      await Promise.resolve()
        .then(() => listener(flow))
        .catch(() => undefined);
    }
  }

  /** Runs `listener` every time a flow ends (succeeded, failed or cancelled). */
  onFinished(listener: (flow: Flow) => void | Promise<void>): void {
    this.finished.push(listener);
  }
}
