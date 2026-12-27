import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { RunnerConfig } from './config.ts';
import type { AgentEngine } from './engine/engine.ts';
import {
  commitLeftovers,
  countCommitsSince,
  prepareWorkspace,
  pushWorkBranch,
  redact,
} from './git.ts';
import type { RunStore } from './store.ts';
import {
  type AgentEvent,
  FINAL_STATUSES,
  type Run,
  type RunFloor,
  type RunRequest,
  type RunStatus,
} from './types.ts';

type StopReason = 'cancel' | 'timeout';

interface Active {
  controller: AbortController;
  reason: StopReason | null;
}

/**
 * Queue and lifecycle of agent runs. A run is: fresh clone on its `agents/*` branch →
 * one engine turn → count commits → push the branch (only it) when asked. At most
 * `maxConcurrent` at once; agents exist only while a run is active (ADR-0014).
 */
export class RunManager {
  private readonly config: RunnerConfig;
  private readonly store: RunStore;
  private readonly engine: AgentEngine;
  private readonly queue: string[] = [];
  private readonly active = new Map<string, Active>();
  private readonly done = new Map<string, Promise<void>>();
  /** Real requests of ephemeral runs (the stored run keeps a redacted copy). */
  private readonly hidden = new Map<string, RunRequest>();
  /** Final text of ephemeral runs, until the caller takes it. */
  private readonly outputs = new Map<string, string>();
  /** Length of a "minute" for timeouts (tests shrink it). */
  private readonly minuteMs: number;

  constructor(
    config: RunnerConfig,
    store: RunStore,
    engine: AgentEngine,
    opts: { minuteMs?: number } = {},
  ) {
    this.config = config;
    this.store = store;
    this.engine = engine;
    this.minuteMs = opts.minuteMs ?? 60_000;
  }

  /** After a restart nothing is running: unfinished runs are closed as failed. */
  async recover(): Promise<number> {
    let repaired = 0;
    for (const run of this.store.list()) {
      if (FINAL_STATUSES.includes(run.status)) continue;
      await this.finish(run, 'FAILED', 'o runner reiniciou antes de terminar');
      repaired += 1;
    }
    return repaired;
  }

  async submit(request: RunRequest): Promise<Run> {
    const id = `run_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
    if (request.ephemeral) this.hidden.set(id, request);
    const run: Run = {
      id,
      request: request.ephemeral ? redactRequest(request) : request,
      branch: request.branch ?? `agents/${id}`,
      status: 'QUEUED',
      createdAt: new Date().toISOString(),
      startedAt: null,
      finishedAt: null,
      result: null,
      error: null,
    };
    await this.store.save(run);
    await this.store.append(id, { kind: 'status', status: 'QUEUED' });
    this.queue.push(id);
    this.pump();
    return run;
  }

  /** Resolves when the run has reached a final status (tests, graceful shutdown). */
  async settled(id: string): Promise<Run | undefined> {
    await this.done.get(id);
    return this.store.get(id);
  }

  /** Resolves when the run reaches a final status, however long it waits in the queue. */
  waitFinal(id: string): Promise<Run | undefined> {
    const run = this.store.get(id);
    if (!run || FINAL_STATUSES.includes(run.status)) return Promise.resolve(run);
    return new Promise((resolve) => {
      const off = this.store.subscribe(id, ({ event }) => {
        if (event.kind === 'status' && FINAL_STATUSES.includes(event.status)) {
          off();
          resolve(this.store.get(id));
        }
      });
    });
  }

  async cancel(id: string): Promise<Run | null> {
    const run = this.store.get(id);
    if (!run) return null;
    if (FINAL_STATUSES.includes(run.status)) return run;
    const queued = this.queue.indexOf(id);
    if (queued >= 0) {
      this.queue.splice(queued, 1);
      this.hidden.delete(id);
      await this.finish(run, 'CANCELLED', null);
      return run;
    }
    const active = this.active.get(id);
    if (active && !active.reason) {
      active.reason = 'cancel';
      active.controller.abort();
      await this.store.append(id, { kind: 'log', text: 'Cancelamento pedido pelo diretor.' });
    }
    return run;
  }

  /** The final text of an ephemeral run (once; null when it did not succeed). */
  takeOutput(id: string): string | null {
    const out = this.outputs.get(id) ?? null;
    this.outputs.delete(id);
    return out;
  }

  get running(): number {
    return this.active.size;
  }

  /** The 3rd floor never touches GitHub. */
  private gitToken(floor: RunFloor): string | null {
    return floor === 'floor.3' ? null : this.config.githubTokens[floor];
  }

  private pump(): void {
    while (this.active.size < this.config.maxConcurrent && this.queue.length > 0) {
      const id = this.queue.shift() as string;
      const run = this.store.get(id);
      if (!run) continue;
      const entry: Active = { controller: new AbortController(), reason: null };
      this.active.set(id, entry);
      const work = this.execute(run, entry)
        .catch(async (e: unknown) => {
          const token = this.gitToken(run.request.floorId);
          const message = redact(e instanceof Error ? e.message : String(e), token);
          await this.finish(run, 'FAILED', message);
        })
        .finally(() => {
          this.active.delete(id);
          this.hidden.delete(id);
          this.pump();
        });
      this.done.set(id, work);
    }
  }

  private async setStatus(run: Run, status: RunStatus, note?: string): Promise<void> {
    run.status = status;
    await this.store.save(run);
    const event: AgentEvent = note ? { kind: 'status', status, note } : { kind: 'status', status };
    await this.store.append(run.id, event);
  }

  private async finish(run: Run, status: RunStatus, error: string | null): Promise<void> {
    run.status = status;
    run.error = error;
    run.finishedAt = new Date().toISOString();
    await this.store.save(run);
    await this.store.append(
      run.id,
      error ? { kind: 'status', status, note: error } : { kind: 'status', status },
    );
  }

  private async execute(run: Run, entry: Active): Promise<void> {
    const request = this.hidden.get(run.id) ?? run.request;
    const auth = { token: this.gitToken(request.floorId) };
    const workDir = join(this.config.dataDir, 'workspaces', run.id);
    run.startedAt = new Date().toISOString();
    await this.setStatus(
      run,
      'PREPARING',
      request.repository ? `clonando ${request.repository}` : 'preparando a pasta',
    );

    const timeoutMs = (request.timeoutMinutes ?? this.config.defaultTimeoutMinutes) * this.minuteMs;
    const timer = setTimeout(() => {
      if (!entry.reason) {
        entry.reason = 'timeout';
        entry.controller.abort();
      }
    }, timeoutMs);

    try {
      const ws = request.repository
        ? await prepareWorkspace({
            remoteUrl: `${this.config.gitBaseUrl}/${request.repository}.git`,
            dir: workDir,
            branch: run.branch,
            baseBranch: request.baseBranch,
            auth,
          })
        : await plainFolder(workDir, request.files ?? {}, request.images ?? {});
      if (entry.reason) {
        await this.finish(run, entry.reason === 'cancel' ? 'CANCELLED' : 'TIMED_OUT', null);
        return;
      }
      await this.setStatus(run, 'RUNNING', `${request.agentName} começou`);

      // Each floor has its own HOME: Claude Code sessions never mix across floors.
      const home = join(this.config.dataDir, 'home', request.floorId);
      await mkdir(home, { recursive: true });
      const author = `${request.agentName} (IA)`;
      const email = `agents+${request.employeeId.replace(/[^A-Za-z0-9_.-]/g, '')}@empresa-virtual.local`;
      const job = {
        cwd: ws.dir,
        prompt: request.prompt,
        allowedTools: request.allowedTools,
        env: {
          HOME: home,
          USERPROFILE: home,
          GIT_AUTHOR_NAME: author,
          GIT_AUTHOR_EMAIL: email,
          GIT_COMMITTER_NAME: author,
          GIT_COMMITTER_EMAIL: email,
        },
        ...(request.systemPrompt ? { systemPrompt: request.systemPrompt } : {}),
        ...(request.model ? { model: request.model } : {}),
        ...(request.effort ? { effort: request.effort } : {}),
      };
      const outcome = await this.engine.run(
        job,
        (event) => {
          // What an ephemeral agent says is never written down.
          if (request.ephemeral && (event.kind === 'text' || event.kind === 'tool')) return;
          void this.store.append(run.id, event);
        },
        entry.controller.signal,
      );

      // A run that publishes its branch keeps every edit: the runner commits what is left.
      if (outcome.ok && !entry.reason && request.push && ws.baseSha) {
        const made = await commitLeftovers(
          ws.dir,
          `chore: changes left uncommitted by ${request.agentName}`.slice(0, 120),
          {
            GIT_AUTHOR_NAME: author,
            GIT_AUTHOR_EMAIL: email,
            GIT_COMMITTER_NAME: author,
            GIT_COMMITTER_EMAIL: email,
          },
        );
        if (made) {
          await this.store.append(run.id, {
            kind: 'log',
            text: 'O runner commitou as alterações que o agente deixou sem commit.',
          });
        }
      }
      const commits = ws.baseSha ? await countCommitsSince(ws.dir, ws.baseSha) : 0;
      let pushedBranch: string | null = null;
      if (outcome.ok && !entry.reason && request.push && commits > 0) {
        await this.store.append(run.id, { kind: 'log', text: `Enviando ${run.branch}…` });
        await pushWorkBranch(ws.dir, run.branch, auth);
        pushedBranch = run.branch;
      }
      if (request.ephemeral && outcome.ok && !entry.reason) {
        this.outputs.set(run.id, outcome.summary);
      }
      run.result = {
        summary: request.ephemeral ? '' : outcome.summary,
        costUsd: outcome.costUsd,
        numTurns: outcome.numTurns,
        sessionId: outcome.sessionId,
        commits,
        pushedBranch,
        deniedTools: outcome.deniedTools,
        usage: outcome.usage,
        models: outcome.models,
      };
      if (entry.reason === 'cancel') await this.finish(run, 'CANCELLED', null);
      else if (entry.reason === 'timeout') {
        await this.finish(
          run,
          'TIMED_OUT',
          `passou de ${request.timeoutMinutes ?? this.config.defaultTimeoutMinutes} min`,
        );
      } else if (outcome.ok) await this.finish(run, 'SUCCEEDED', null);
      else await this.finish(run, 'FAILED', outcome.error ?? 'falha do agente');
    } finally {
      clearTimeout(timer);
      // The pushed branch is the deliverable; the clone is disposable.
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

/** What the disk keeps of an ephemeral request: who and how, not what was said. */
function redactRequest(request: RunRequest): RunRequest {
  const { files: _files, ...rest } = request;
  return { ...rest, prompt: '(conversa — não guardada)' };
}

/** A run without repository: an empty folder with the given files, no git. */
async function plainFolder(
  dir: string,
  files: Record<string, string>,
  images: Record<string, string>,
): Promise<{ dir: string; baseSha: null }> {
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    // Plain names only: nothing outside the folder.
    await writeFile(join(dir, basename(name)), content);
  }
  for (const [name, path] of Object.entries(images))
    await copyFile(path, join(dir, basename(name)));
  return { dir, baseSha: null };
}
