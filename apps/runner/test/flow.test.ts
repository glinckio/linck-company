import { describe, expect, it } from 'vitest';
import type { EngineJob } from '../src/engine/engine.ts';
import { FakeEngine } from '../src/engine/fake.ts';
import { FlowManager } from '../src/flow/manager.ts';
import { readVerdict, toolsFor } from '../src/flow/roles.ts';
import { FlowStore } from '../src/flow/store.ts';
import type { Flow } from '../src/flow/types.ts';
import { isSafeCommand, validateFlowRequest } from '../src/flow/validate.ts';
import type { PullRequestHost } from '../src/github-api.ts';
import { RunManager } from '../src/manager.ts';
import { RunStore } from '../src/store.ts';
import { fakeGitHub, flowRequest, sh, testConfig } from './helpers.ts';

const roleOf = (job: EngineJob) => {
  const label = /^Você é [^,]+, (.+?) de uma equipe/.exec(job.systemPrompt ?? '')?.[1] ?? '';
  if (label === 'Product Owner') return 'PO';
  if (label.startsWith('Arquiteto')) return 'ARCH';
  if (label === 'Tech Lead') return 'TL';
  if (label === 'Dev Full Stack') return 'DEV';
  if (label === 'QA') return 'QA';
  return 'REV';
};

class FakeHost implements PullRequestHost {
  opened: Array<{ repository: string; token: string; head: string; base: string; body: string }> =
    [];
  /** Next PR call fails like GitHub refusing a token without Pull requests: write. */
  failNext = false;
  async defaultBranch() {
    return 'main';
  }
  async state() {
    return 'OPEN' as const;
  }
  async open(
    repository: string,
    token: string,
    pr: { title: string; head: string; base: string; body: string },
  ) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('GitHub respondeu 403 ao abrir o PR');
    }
    this.opened.push({ repository, token, ...pr });
    return { url: 'https://github.com/acme/loja/pull/7', number: 7 };
  }
}

/** QA and review answer from a script: one verdict per call, "APROVADO" when it runs out. */
async function setup(verdicts: { QA?: string[]; REV?: string[] } = {}) {
  const gh = fakeGitHub();
  const config = testConfig(gh);
  const runStore = new RunStore(config.dataDir);
  await runStore.load();
  const queue = { QA: [...(verdicts.QA ?? [])], REV: [...(verdicts.REV ?? [])] };
  const engine = new FakeEngine({
    commit: (job) => roleOf(job) === 'DEV',
    summary: (job) => {
      const role = roleOf(job);
      if (role === 'QA' || role === 'REV') {
        return `Relatório de ${role}.\n\nVEREDITO: ${queue[role].shift() ?? 'APROVADO'}`;
      }
      return `Documento de ${role}.`;
    },
  });
  const runs = new RunManager(config, runStore, engine);
  const store = new FlowStore(config.dataDir);
  await store.load();
  const host = new FakeHost();
  const flows = new FlowManager(config, store, runs, host);
  return { gh, config, engine, runs, store, host, flows };
}

const kinds = (f: Flow | undefined) => f?.steps.map((s) => `${s.kind}:${s.status}`) ?? [];

describe('1st-floor product pipeline (ADR-0021)', () => {
  it('runs PO → TL → approval → designer → design review → TL → Dev → TL review → PR', async () => {
    const gh = fakeGitHub();
    const config = testConfig(gh);
    const runStore = new RunStore(config.dataDir);
    await runStore.load();
    const verdicts = ['MUDANÇAS']; // the design reviewer sends the first design back
    const engine = new FakeEngine({
      commit: (job) => job.allowedTools.includes('Edit'),
      summary: (job) =>
        job.prompt.includes('VEREDITO:')
          ? `Revisão.\n\nVEREDITO: ${verdicts.shift() ?? 'APROVADO'}`
          : `Documento: ${/Seu papel: ([^.]+)/.exec(job.prompt)?.[1] ?? '?'}`,
    });
    const runs = new RunManager(config, runStore, engine);
    const store = new FlowStore(config.dataDir);
    await store.load();
    const host = new FakeHost();
    const flows = new FlowManager(config, store, runs, host);
    const request = validateFlowRequest(flowRequest);
    if (!request.ok) throw new Error(request.error);
    const { id } = await flows.start(request.value);
    let flow = await flows.idle(id);
    expect(flow?.status).toBe('AWAITING_APPROVAL');
    expect(flow?.steps.map((s) => s.agentName)).toEqual(['Bruno Carvalho', 'Igor Batista']);
    await flows.approve(id);
    flow = await flows.idle(id);
    expect(flow?.error).toBeNull();
    expect(flow?.status).toBe('SUCCEEDED');
    expect(kinds(flow)).toEqual([
      'REQUIREMENTS:DONE',
      'ARCHITECTURE:DONE',
      'DESIGN:DONE',
      'DESIGN_REVIEW:DONE',
      'DESIGN:DONE',
      'DESIGN_REVIEW:DONE',
      'PLAN:DONE',
      'IMPLEMENTATION:DONE',
      'REVIEW:DONE',
      'PULL_REQUEST:DONE',
    ]);
    expect(flow?.steps.map((s) => s.agentName)).toEqual([
      'Bruno Carvalho',
      'Igor Batista',
      'Aline Moraes',
      'Gustavo Reis',
      'Aline Moraes',
      'Gustavo Reis',
      'Igor Batista',
      'Natália Freitas',
      'Igor Batista',
      null,
    ]);
    // The second design got the reviewer's notes; the dev got the approved design.
    expect(engine.jobs[4]?.prompt).toContain('Ajustes pedidos pelo revisor de UI/UX');
    expect(engine.jobs[7]?.prompt).toContain('Design aprovado (UI/UX)');
    // The tech lead may run the tests only when reviewing code.
    expect(engine.jobs[6]?.allowedTools.some((t) => t.includes('npm'))).toBe(false);
    expect(engine.jobs[8]?.allowedTools).toContain('Bash(npm test)');
    // Designers never write files.
    for (const j of [engine.jobs[2], engine.jobs[3]]) expect(j?.allowedTools).not.toContain('Edit');
    expect(host.opened[0]?.body).toContain('Design (UI/UX)');
    expect(flow?.reworks).toBe(0);
  });
});

describe('team flow (ADR-0014, stage 3)', () => {
  it('runs PO → architect, waits for the director, then goes all the way to a PR', async () => {
    const { flows, host, gh, engine } = await setup();
    const started = await flows.start(flowRequest);
    let flow = await flows.idle(started.id);
    expect(flow?.status).toBe('AWAITING_APPROVAL');
    expect(kinds(flow)).toEqual(['REQUIREMENTS:DONE', 'ARCHITECTURE:DONE']);
    expect(flow?.steps[1]?.document).toBe('Documento de ARCH.');
    // Nothing was published before the approval.
    expect(sh(['branch', '--list', 'agents/*'], gh.bare)).toBe('');

    expect(await flows.approve(started.id)).not.toBe('NOT_AWAITING');
    flow = await flows.idle(started.id);
    expect(flow?.error).toBeNull();
    expect(flow?.status).toBe('SUCCEEDED');
    expect(kinds(flow)).toEqual([
      'REQUIREMENTS:DONE',
      'ARCHITECTURE:DONE',
      'PLAN:DONE',
      'IMPLEMENTATION:DONE',
      'QA:DONE',
      'REVIEW:DONE',
      'PULL_REQUEST:DONE',
    ]);
    expect(flow?.pullRequestUrl).toBe('https://github.com/acme/loja/pull/7');
    // The developer's commits are on the flow's branch, main untouched.
    expect(sh(['rev-list', '--count', `main..${flow?.branch}`], gh.bare)).toBe('1');
    expect(sh(['rev-list', '--count', 'main'], gh.bare)).toBe('1');
    // One PR, from the work branch to the default branch, with every document.
    expect(host.opened).toHaveLength(1);
    expect(host.opened[0]).toMatchObject({
      repository: 'acme/loja',
      token: 'ghp_floor1secretvalue000000',
      head: flow?.branch,
      base: 'main',
    });
    for (const doc of ['Documento de PO.', 'Documento de ARCH.', 'Documento de TL.', 'VEREDITO']) {
      expect(host.opened[0]?.body).toContain(doc);
    }
    // Each role ran as its own agent, all on the same branch.
    expect(engine.jobs.map(roleOf)).toEqual(['PO', 'ARCH', 'TL', 'DEV', 'QA', 'REV']);
  });

  it('gives each role only its tools; only the developer writes', () => {
    const flow = { request: { ...flowRequest, setupCommand: 'npm ci' } } as Flow;
    const dev = toolsFor('FULLSTACK_DEVELOPER', flow);
    expect(dev).toEqual(
      expect.arrayContaining([
        'Edit',
        'Write',
        'Bash(git commit *)',
        'Bash(npm test *)',
        'Bash(npm ci)',
      ]),
    );
    for (const role of [
      'PRODUCT_OWNER',
      'SOFTWARE_ARCHITECT',
      'TECH_LEAD',
      'CODE_REVIEWER',
    ] as const) {
      const tools = toolsFor(role, flow);
      expect(tools).not.toContain('Edit');
      expect(tools).not.toContain('Write');
      expect(tools.some((t) => t.includes('npm'))).toBe(false);
    }
    const qa = toolsFor('QA_ENGINEER', flow);
    expect(qa).toContain('Bash(npm test *)');
    expect(qa).not.toContain('Edit');
    for (const t of [...dev, ...qa]) expect(t).not.toMatch(/git push|git remote|git config|gh /);
  });

  it('a change request from the director re-runs the architect with the note', async () => {
    const { flows, engine } = await setup();
    const { id } = await flows.start(flowRequest);
    await flows.idle(id);
    await flows.revise(id, 'Use o componente de formulário que já existe.');
    const flow = await flows.idle(id);
    expect(flow?.status).toBe('AWAITING_APPROVAL');
    expect(kinds(flow)).toEqual(['REQUIREMENTS:DONE', 'ARCHITECTURE:DONE', 'ARCHITECTURE:DONE']);
    expect(flow?.steps[2]?.attempt).toBe(2);
    expect(engine.jobs.at(-1)?.prompt).toContain('Use o componente de formulário que já existe.');
    expect(await flows.approve('nope')).toBe('NOT_FOUND');
  });

  it('sends rejected work back to the developer, at most twice', async () => {
    const ok = await setup({ QA: ['MUDANÇAS'], REV: ['MUDANÇAS'] });
    const a = await ok.flows.start(flowRequest);
    await ok.flows.idle(a.id);
    await ok.flows.approve(a.id);
    const fixed = await ok.flows.idle(a.id);
    expect(fixed?.status).toBe('SUCCEEDED');
    expect(fixed?.reworks).toBe(2);
    expect(kinds(fixed).filter((k) => k.startsWith('IMPLEMENTATION'))).toHaveLength(3);
    // The developer got the rejection to fix.
    const devPrompts = ok.engine.jobs.filter((j) => roleOf(j) === 'DEV').map((j) => j.prompt);
    expect(devPrompts[1]).toContain('Correções pedidas (QA)');
    expect(devPrompts[2]).toContain('Correções pedidas (Revisor)');

    const stuck = await setup({ QA: ['MUDANÇAS', 'MUDANÇAS', 'MUDANÇAS'] });
    const b = await stuck.flows.start(flowRequest);
    await stuck.flows.idle(b.id);
    await stuck.flows.approve(b.id);
    const failed = await stuck.flows.idle(b.id);
    expect(failed?.status).toBe('FAILED');
    expect(failed?.error).toContain('reprovado 3 vezes');
    expect(stuck.host.opened).toHaveLength(0);
  });

  it('cancels a flow waiting for approval and survives a restart while waiting', async () => {
    const { flows, store, config, runs, host } = await setup();
    const a = await flows.start(flowRequest);
    const b = await flows.start(flowRequest);
    await flows.idle(a.id);
    await flows.idle(b.id);
    const cancelled = await flows.cancel(a.id);
    expect(typeof cancelled !== 'string' && cancelled.status).toBe('CANCELLED');
    expect(await flows.approve(a.id)).toBe('FINISHED');

    // A new runner process: the flow still waits for the director.
    const store2 = new FlowStore(config.dataDir);
    await store2.load();
    const flows2 = new FlowManager(config, store2, runs, host);
    expect(await flows2.recover()).toBe(0);
    expect(store2.get(b.id)?.status).toBe('AWAITING_APPROVAL');
    expect(store.get(b.id)?.phase).toBe('AWAITING_APPROVAL');
  });

  it('fails without a PR when the developer commits nothing', async () => {
    const { flows, host, engine } = await setup();
    (engine as unknown as { opts: { commit: boolean } }).opts.commit = false;
    const { id } = await flows.start(flowRequest);
    await flows.idle(id);
    await flows.approve(id);
    const flow = await flows.idle(id);
    expect(flow?.status).toBe('FAILED');
    expect(flow?.error).toContain('nenhum commit');
    expect(host.opened).toHaveLength(0);
  });
});

describe('trying a stopped flow again', () => {
  const jobsOf = (engine: { jobs: { systemPrompt?: string }[] }) =>
    engine.jobs.map((j) => roleOf(j as never));

  it('resumes at the step that failed and keeps what was done', async () => {
    const { flows, host, engine } = await setup();
    host.failNext = true;
    const { id } = await flows.start(flowRequest);
    await flows.idle(id);
    await flows.approve(id);
    const failed = await flows.idle(id);
    expect(failed?.status).toBe('FAILED');
    expect(failed?.error).toContain('403');
    const before = jobsOf(engine).length;

    const retried = await flows.retry(id);
    expect(typeof retried !== 'string' && retried.status).toBe('RUNNING');
    const done = await flows.idle(id);
    expect(done?.status).toBe('SUCCEEDED');
    expect(done?.error).toBeNull();
    expect(done?.pullRequestUrl).toBe('https://github.com/acme/loja/pull/7');
    // Only the pull request was tried again: no role ran twice.
    expect(jobsOf(engine).length).toBe(before);
    expect(kinds(done).filter((k) => k.startsWith('PULL_REQUEST'))).toEqual([
      'PULL_REQUEST:FAILED',
      'PULL_REQUEST:DONE',
    ]);
    expect(await flows.retry(id)).toBe('NOT_RETRYABLE');
  });

  it('gives rejected work a new round with the developer', async () => {
    const { flows, engine } = await setup({ QA: ['MUDANÇAS', 'MUDANÇAS', 'MUDANÇAS'] });
    const { id } = await flows.start(flowRequest);
    await flows.idle(id);
    await flows.approve(id);
    expect((await flows.idle(id))?.status).toBe('FAILED');
    const devRuns = () => jobsOf(engine).filter((r) => r === 'DEV').length;
    expect(devRuns()).toBe(3);
    await flows.retry(id);
    const done = await flows.idle(id);
    expect(done?.status).toBe('SUCCEEDED');
    expect(devRuns()).toBe(4);
    expect(jobsOf(engine).filter((r) => r === 'PO')).toHaveLength(1);
  });

  it('a flow cancelled while waiting goes back to waiting for the director', async () => {
    const { flows, engine } = await setup();
    const { id } = await flows.start(flowRequest);
    await flows.idle(id);
    await flows.cancel(id);
    const before = engine.jobs.length;
    const back = await flows.retry(id);
    expect(typeof back !== 'string' && back.status).toBe('AWAITING_APPROVAL');
    expect(engine.jobs.length).toBe(before);
    expect(await flows.retry(id)).toBe('NOT_RETRYABLE');
    expect(await flows.retry('nope')).toBe('NOT_FOUND');
  });
});

describe('flow input', () => {
  it('reads verdicts; no verdict is never an approval', () => {
    expect(readVerdict('ok\n\nVEREDITO: APROVADO')).toBe('APPROVED');
    expect(readVerdict('VEREDITO: APROVADO\n...\nVEREDITO: **MUDANÇAS**')).toBe('CHANGES');
    expect(readVerdict('parece bom')).toBe('CHANGES');
  });

  it('accepts only plain toolchain commands', () => {
    for (const ok of [
      'npm test',
      'pnpm install',
      'npm run test:unit',
      'python3 -m pytest',
      'go test ./...',
    ]) {
      expect(isSafeCommand(ok), ok).toBe(true);
    }
    for (const bad of [
      'npm test && git push',
      'rm -rf /',
      'npm test; curl x',
      'bash -c x',
      'npm run $(whoami)',
      'make git push',
      'npm test | tee x',
    ]) {
      expect(isSafeCommand(bad), bad).toBe(false);
    }
  });

  it('validates the request and the whole team of the floor pipeline (ADR-0021)', () => {
    const ok = validateFlowRequest(flowRequest);
    expect(ok.ok && ok.value.pipeline).toBe('product');
    // The 1st floor needs the design roles, not the architect, QA or code reviewer.
    expect(ok.ok && Object.keys(ok.value.team).sort()).toEqual([
      'DESIGN_REVIEWER',
      'FULLSTACK_DEVELOPER',
      'PRODUCT_OWNER',
      'TECH_LEAD',
      'UI_DESIGNER',
    ]);
    const { DESIGN_REVIEWER: _d, ...noDesignReviewer } = flowRequest.team;
    expect(validateFlowRequest({ ...flowRequest, team: noDesignReviewer })).toEqual({
      ok: false,
      error: 'campo inválido: team.DESIGN_REVIEWER',
    });
    const { CODE_REVIEWER: _, ...noReviewer } = flowRequest.team;
    expect(validateFlowRequest({ ...flowRequest, team: noReviewer }).ok).toBe(true);
    const second = { ...flowRequest, floorId: 'floor.2' as const };
    const classic = validateFlowRequest(second);
    expect(classic.ok && classic.value.pipeline).toBe('classic');
    expect(validateFlowRequest({ ...second, team: noReviewer })).toEqual({
      ok: false,
      error: 'campo inválido: team.CODE_REVIEWER',
    });
    expect(validateFlowRequest({ ...flowRequest, testCommand: 'npm test; rm -rf /' })).toEqual({
      ok: false,
      error: 'campo inválido: testCommand',
    });
    expect(validateFlowRequest({ ...flowRequest, baseBranch: 'agents/x' }).ok).toBe(false);
  });
});
