import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { git } from '../git.ts';
import type { AgentEvent } from '../types.ts';
import type { AgentEngine, EngineJob, EngineOutcome } from './engine.ts';

/** What one fake run "spends", so the ledger has numbers to show in tests and demos. */
export const FAKE_USAGE = {
  inputTokens: 1200,
  outputTokens: 300,
  cacheReadTokens: 5000,
  cacheCreationTokens: 800,
} as const;
export const FAKE_COST_USD = 0.02;

export interface FakeEngineOptions {
  /** Milliseconds the "agent" takes (cancel/timeout tests). */
  delayMs?: number;
  /** Writes and commits a file, like a developer would (or only for some jobs). */
  commit?: boolean | ((job: EngineJob) => boolean);
  /** Final message per job (tests of the team flow answer per role). */
  summary?: (job: EngineJob) => string;
  fail?: string;
}

/**
 * Stand-in agent for tests and for trying the runner without tokens (`RUNNER_ENGINE=fake`).
 * Spends no tokens and touches only the run's own workspace.
 */
export class FakeEngine implements AgentEngine {
  readonly name = 'fake';
  readonly jobs: EngineJob[] = [];
  private readonly opts: FakeEngineOptions;

  constructor(opts: FakeEngineOptions = {}) {
    this.opts = opts;
  }

  async run(
    job: EngineJob,
    onEvent: (event: AgentEvent) => void,
    signal: AbortSignal,
  ): Promise<EngineOutcome> {
    this.jobs.push(job);
    onEvent({ kind: 'started', model: 'fake', sessionId: 'fake-session' });
    onEvent({ kind: 'text', text: 'Lendo a tarefa…' });
    const aborted = await new Promise<boolean>((resolve) => {
      if (signal.aborted) return resolve(true);
      const t = setTimeout(() => resolve(false), this.opts.delayMs ?? 0);
      signal.addEventListener('abort', () => {
        clearTimeout(t);
        resolve(true);
      });
    });
    const spend = { ...FAKE_USAGE, costUsd: FAKE_COST_USD };
    const base = {
      costUsd: FAKE_COST_USD,
      numTurns: 1,
      sessionId: 'fake-session',
      deniedTools: [],
      usage: { ...FAKE_USAGE },
      models: { 'fake-model': spend },
    };
    if (aborted) return { ...base, ok: false, summary: '', error: 'interrompido' };
    if (this.opts.fail) return { ...base, ok: false, summary: '', error: this.opts.fail };
    const commit =
      typeof this.opts.commit === 'function' ? this.opts.commit(job) : this.opts.commit;
    if (commit) {
      onEvent({ kind: 'tool', name: 'Write', detail: 'AGENT_NOTES.md' });
      await writeFile(
        join(job.cwd, 'AGENT_NOTES.md'),
        `# Notas ${this.jobs.length}\n\n${job.prompt}\n`,
      );
      await git(['add', 'AGENT_NOTES.md'], { cwd: job.cwd, env: { ...job.env } });
      await git(['commit', '-m', 'docs: agent notes'], { cwd: job.cwd, env: { ...job.env } });
      onEvent({ kind: 'tool_result', isError: false });
    }
    return { ...base, ok: true, summary: this.opts.summary?.(job) ?? 'Feito.', error: null };
  }
}
