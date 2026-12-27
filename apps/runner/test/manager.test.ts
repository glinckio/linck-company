import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FAKE_COST_USD, FAKE_USAGE, FakeEngine } from '../src/engine/fake.ts';
import { GitError, pushWorkBranch, redact } from '../src/git.ts';
import { RunManager } from '../src/manager.ts';
import { RunStore } from '../src/store.ts';
import { baseRequest, fakeGitHub, sh, testConfig } from './helpers.ts';

async function setup(engine: FakeEngine, extra: Record<string, string> = {}) {
  const gh = fakeGitHub();
  const config = testConfig(gh, extra);
  const store = new RunStore(config.dataDir);
  await store.load();
  const manager = new RunManager(config, store, engine, { minuteMs: 300 });
  return { gh, config, store, manager };
}

describe('RunManager', () => {
  it('runs an agent on its own branch and pushes only that branch', async () => {
    const engine = new FakeEngine({ commit: true });
    const { gh, manager, store, config } = await setup(engine);
    const run = await manager.submit({ ...baseRequest, push: true });
    expect(run.branch).toBe(`agents/${run.id}`);
    const done = await manager.settled(run.id);
    expect(done?.status).toBe('SUCCEEDED');
    expect(done?.result).toMatchObject({ commits: 1, pushedBranch: run.branch, summary: 'Feito.' });
    // What it spent is kept for the accountant.
    expect(done?.result?.usage).toEqual(FAKE_USAGE);
    expect(done?.result?.models?.['fake-model']?.costUsd).toBe(FAKE_COST_USD);
    // The remote has the agent's branch with the agent as author; main is untouched.
    expect(sh(['log', '-1', '--format=%an <%ae>', run.branch], gh.bare)).toBe(
      'Natália Freitas (IA) <agents+emp_7@empresa-virtual.local>',
    );
    expect(sh(['rev-list', '--count', 'main'], gh.bare)).toBe('1');
    // The agent never saw a GitHub token; its HOME is the floor's own.
    const env = engine.jobs[0]?.env ?? {};
    expect(Object.values(env).join(' ')).not.toContain('ghp_floor1');
    expect(env.HOME).toBe(join(config.dataDir, 'home', 'floor.1'));
    // The clone is disposable; the activity log is kept.
    expect(existsSync(join(config.dataDir, 'workspaces', run.id))).toBe(false);
    const kinds = store.eventsOf(run.id).map((e) => e.event.kind);
    expect(kinds).toContain('tool');
    expect(store.eventsOf(run.id).at(-1)?.event).toEqual({ kind: 'status', status: 'SUCCEEDED' });
  });

  it('commits what the agent left uncommitted and pushes it, as the agent', async () => {
    const { gh, manager, store } = await setup(new FakeEngine({ commit: true, editOnly: true }));
    const run = await manager.submit({ ...baseRequest, push: true });
    const done = await manager.settled(run.id);
    expect(done?.result).toMatchObject({ commits: 1, pushedBranch: run.branch });
    expect(sh(['log', '-1', '--format=%an|%s', run.branch], gh.bare)).toBe(
      'Natália Freitas (IA)|chore: changes left uncommitted by Natália Freitas',
    );
    expect(sh(['show', `${run.branch}:README.md`], gh.bare)).toContain('Editado sem commit');
    const logs = store.eventsOf(run.id).map((e) => e.event);
    expect(logs).toContainEqual({
      kind: 'log',
      text: 'O runner commitou as alterações que o agente deixou sem commit.',
    });
  });

  it('does not push when not asked or when there is nothing new', async () => {
    const { gh, manager } = await setup(new FakeEngine({ commit: false }));
    const run = await manager.submit({ ...baseRequest, push: true });
    const done = await manager.settled(run.id);
    expect(done?.result).toMatchObject({ commits: 0, pushedBranch: null });
    expect(sh(['branch', '--list', 'agents/*'], gh.bare)).toBe('');
  });

  it('continues an existing agents/* branch in a later step', async () => {
    const { gh, manager } = await setup(new FakeEngine({ commit: true }));
    const first = await manager.submit({ ...baseRequest, branch: 'agents/task-1', push: true });
    await manager.settled(first.id);
    const second = await manager.submit({
      ...baseRequest,
      branch: 'agents/task-1',
      prompt: 'Mais notas.',
      push: true,
    });
    // The fake rewrites the same file: a second commit on top of the first.
    const done = await manager.settled(second.id);
    expect(done?.status).toBe('SUCCEEDED');
    expect(sh(['rev-list', '--count', 'agents/task-1'], gh.bare)).toBe('3');
  });

  it('runs one at a time and cancels a queued run', async () => {
    const { manager, store } = await setup(new FakeEngine({ delayMs: 600 }));
    const a = await manager.submit(baseRequest);
    const b = await manager.submit(baseRequest);
    expect(store.get(b.id)?.status).toBe('QUEUED');
    await manager.cancel(b.id);
    expect(store.get(b.id)?.status).toBe('CANCELLED');
    expect((await manager.settled(a.id))?.status).toBe('SUCCEEDED');
  });

  it('cancels a running agent', async () => {
    const { manager, store } = await setup(new FakeEngine({ delayMs: 10_000 }));
    const run = await manager.submit(baseRequest);
    while (store.get(run.id)?.status !== 'RUNNING') await new Promise((r) => setTimeout(r, 20));
    await manager.cancel(run.id);
    expect((await manager.settled(run.id))?.status).toBe('CANCELLED');
  });

  it('times out', async () => {
    const { manager } = await setup(new FakeEngine({ delayMs: 10_000 }));
    const run = await manager.submit({ ...baseRequest, timeoutMinutes: 1 });
    const done = await manager.settled(run.id);
    expect(done?.status).toBe('TIMED_OUT');
  });

  it('fails cleanly when the repository does not exist, without leaking the token', async () => {
    const { manager } = await setup(new FakeEngine());
    const run = await manager.submit({ ...baseRequest, repository: 'acme/nao-existe' });
    const done = await manager.settled(run.id);
    expect(done?.status).toBe('FAILED');
    expect(done?.error).toContain('git clone falhou');
    expect(done?.error).not.toContain('ghp_floor1');
  });

  it('marks runs interrupted by a restart as failed', async () => {
    const { config, manager, store } = await setup(new FakeEngine({ delayMs: 10_000 }));
    const run = await manager.submit(baseRequest);
    while (store.get(run.id)?.status !== 'RUNNING') await new Promise((r) => setTimeout(r, 20));
    // A new process reads the same data dir.
    const store2 = new RunStore(config.dataDir);
    await store2.load();
    const manager2 = new RunManager(config, store2, new FakeEngine());
    expect(await manager2.recover()).toBe(1);
    expect(store2.get(run.id)).toMatchObject({
      status: 'FAILED',
      error: expect.stringContaining('reiniciou'),
    });
    await manager.cancel(run.id);
    await manager.settled(run.id);
  });
});

describe('git safety', () => {
  it('refuses to push anything outside agents/*', async () => {
    const gh = fakeGitHub();
    const dir = join(gh.root, 'work');
    sh(['clone', gh.bare, dir]);
    await expect(pushWorkBranch(dir, 'main', { token: null })).rejects.toBeInstanceOf(GitError);
    sh(['checkout', '-b', 'agents/x'], dir);
    await expect(pushWorkBranch(dir, 'agents/y', { token: null })).rejects.toThrow('HEAD está em');
  });

  it('redacts tokens from messages', () => {
    const msg = 'fatal: Authorization: Basic abc123 for ghp_ABCDEFGHIJKLMNOP and secret-tok';
    expect(redact(msg, 'secret-tok')).toBe('fatal: Authorization: *** for *** and ***');
  });
});
