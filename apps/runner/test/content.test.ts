import { mkdtempSync } from 'node:fs';
import { readdir, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ContentManager } from '../src/content/manager.ts';
import {
  type ContentProducer,
  DemoProducer,
  NoProducer,
  type StepContext,
  type StepOutput,
} from '../src/content/producer.ts';
import { CONTENT_ROLES } from '../src/content/roles.ts';
import { nextSlot } from '../src/content/schedule.ts';
import type { ContentCycle, ContentStepKind, ContentTeam } from '../src/content/types.ts';
import { FakeEngine } from '../src/engine/fake.ts';
import { createRunnerServer } from '../src/http.ts';
import { RunManager } from '../src/manager.ts';
import { RunStore } from '../src/store.ts';
import { API_TOKEN, testConfig } from './helpers.ts';

const team: ContentTeam = Object.fromEntries(
  CONTENT_ROLES.map((r, i) => [r, { employeeId: `emp_${i + 20}`, agentName: `Pessoa ${i}` }]),
);
const tempDir = () => mkdtempSync(join(tmpdir(), 'content-test-'));

type Hook = (
  step: ContentStepKind,
  cycle: Readonly<ContentCycle>,
  ctx: StepContext,
) => Promise<StepOutput | undefined>;

/** Makes tiny files at once; `hook` changes what a step does. */
class TestProducer implements ContentProducer {
  readonly demo = false;
  readonly ran: ContentStepKind[] = [];
  private readonly hook: Hook;
  constructor(hook: Hook = async () => undefined) {
    this.hook = hook;
  }
  async unavailable() {
    return null;
  }
  async run(step: ContentStepKind, cycle: Readonly<ContentCycle>, ctx: StepContext) {
    this.ran.push(step);
    const special = await this.hook(step, cycle, ctx);
    if (special) return special;
    if (step === 'TOPIC') return { topic: { title: 'Pauta', reason: 'Motivo', references: [] } };
    if (step === 'QA') return { qa: { passed: true, checks: [] } };
    if (step !== 'RENDER') return {};
    const n = (cycle.video?.version ?? 0) + 1;
    await writeFile(join(ctx.dir, `v${n}.mp4`), `video ${n}`);
    await writeFile(join(ctx.dir, `t${n}.jpg`), `thumb ${n}`);
    return {
      video: {
        videoFile: `v${n}.mp4`,
        thumbnailFile: `t${n}.jpg`,
        title: 'Título',
        description: 'Descrição',
        durationSeconds: 30,
      },
    };
  }
}

async function open(producer: ContentProducer, dir = tempDir(), now?: () => Date) {
  const manager = new ContentManager(dir, producer, now);
  await manager.load();
  return { manager, dir };
}

const STEPS = [
  'RESEARCH',
  'TOPIC',
  'SCRIPT',
  'STORYBOARD',
  'PRODUCTION',
  'THUMBNAIL',
  'RENDER',
  'QA',
];
/** A step that never ends by itself. */
const forever = () => new Promise<undefined>(() => {});
const until = async (check: () => boolean) => {
  for (let i = 0; i < 400 && !check(); i++) await new Promise((r) => setTimeout(r, 5));
  expect(check()).toBe(true);
};

describe('content cycle (ADR-0025)', () => {
  it('runs every step once, in order, and waits for the director', async () => {
    const producer = new TestProducer();
    const { manager } = await open(producer);
    const cycle = await manager.start(team, null);
    await manager.idle();
    expect(producer.ran).toEqual(STEPS);
    expect(cycle.status).toBe('AWAITING_APPROVAL');
    expect(cycle.video?.version).toBe(1);
    expect(cycle.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(cycle.approval).toBeNull();
    expect(manager.activity()).toEqual([]);
  });

  it('allows a single video, even with two clicks at once or one awaiting approval', async () => {
    const { manager } = await open(new TestProducer());
    const both = await Promise.allSettled([manager.start(team, null), manager.start(team, null)]);
    expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    await manager.idle();
    await expect(manager.start(team, null)).rejects.toThrow('já existe um vídeo em andamento');
    expect(manager.list()).toHaveLength(1);
    await manager.reject(manager.list()[0]?.id ?? '', 'não gostei');
    await manager.start(team, null);
    await manager.idle();
    expect(manager.list()).toHaveLength(2);
  });

  it('continues from the interrupted step after a restart, without redoing the rest', async () => {
    const first = new TestProducer((step) =>
      step === 'STORYBOARD' ? forever() : Promise.resolve(undefined),
    );
    const { manager, dir } = await open(first);
    const cycle = await manager.start(team, 'Closures');
    await until(() => cycle.status === 'STORYBOARDING');
    // The process dies here: a new manager reads the same folder.
    const second = new TestProducer();
    const { manager: next } = await open(second, dir);
    expect(await next.recover()).toBe(1);
    await next.idle();
    expect(second.ran).toEqual(STEPS.slice(3));
    expect(next.active()).toMatchObject({
      status: 'AWAITING_APPROVAL',
      requestedTopic: 'Closures',
    });
    // Waiting for the director does not run anything again.
    const third = new TestProducer();
    const { manager: again } = await open(third, dir);
    expect(await again.recover()).toBe(0);
    expect(third.ran).toEqual([]);
  });

  it('approves only the exact version seen', async () => {
    const { manager, dir } = await open(new TestProducer());
    const cycle = await manager.start(team, null);
    await expect(manager.approve(cycle.id, 'a'.repeat(64))).rejects.toThrow();
    await manager.idle();
    await expect(manager.approve(cycle.id, 'a'.repeat(64))).rejects.toThrow('mudou');
    const seen = cycle.hash as string;
    // The file changed on disk after the director opened it.
    await writeFile(join(dir, 'content-files', cycle.id, 'v1.mp4'), 'outro vídeo');
    await expect(manager.approve(cycle.id, seen)).rejects.toThrow('mudou');
    expect(cycle.status).toBe('AWAITING_APPROVAL');
    await manager.approve(cycle.id, cycle.hash as string);
    expect(cycle.status).toBe('APPROVED');
    expect(cycle.approval?.hash).toBe(cycle.hash);
  });

  it('a new title or an adjustment cancels the approval', async () => {
    const producer = new TestProducer();
    const { manager, dir } = await open(producer);
    const cycle = await manager.start(team, null);
    await manager.idle();
    const old = cycle.hash as string;
    await manager.approve(cycle.id, old);
    await manager.setMetadata(cycle.id, 'Outro título', 'Descrição');
    expect(cycle).toMatchObject({ status: 'AWAITING_APPROVAL', approval: null });
    await expect(manager.approve(cycle.id, old)).rejects.toThrow('mudou');

    await manager.approve(cycle.id, cycle.hash as string);
    await manager.revise(cycle.id, 'Gancho mais forte', 'SCRIPT');
    expect(cycle.approval).toBeNull();
    await manager.idle();
    expect(producer.ran.slice(8)).toEqual(STEPS.slice(2));
    expect(cycle).toMatchObject({ status: 'AWAITING_APPROVAL', comment: 'Gancho mais forte' });
    expect(cycle.video?.version).toBe(2);
    // One version per video: the first files are gone.
    expect((await readdir(join(dir, 'content-files', cycle.id))).sort()).toEqual([
      't2.jpg',
      'v2.mp4',
    ]);
  });

  it('corrects a failed review at most twice, then stops; the director may allow more', async () => {
    let pass = false;
    const producer = new TestProducer(async (step) =>
      step === 'QA' ? { qa: { passed: pass, checks: [] }, redoFrom: 'RENDER' } : undefined,
    );
    const { manager } = await open(producer);
    const cycle = await manager.start(team, null);
    await manager.idle();
    expect(producer.ran.filter((s) => s === 'QA')).toHaveLength(3);
    expect(producer.ran.filter((s) => s === 'SCRIPT')).toHaveLength(1);
    expect(cycle).toMatchObject({ status: 'BLOCKED', usage: { corrections: 2 } });
    await expect(manager.start(team, null)).rejects.toThrow('já existe');
    pass = true;
    await manager.resume(cycle.id);
    await manager.idle();
    expect(cycle.status).toBe('AWAITING_APPROVAL');
    expect(producer.ran.filter((s) => s === 'QA')).toHaveLength(4);
  });

  it.each([
    ['aiCalls', 'chamadas de IA'],
    ['voiceChars', 'caracteres de voz'],
    ['costUsd', 'US$'],
  ] as const)('stops before passing the %s limit and keeps what exists', async (key, name) => {
    const producer = new TestProducer(async (step, _cycle, ctx) => {
      if (step !== 'STORYBOARD') return undefined;
      // A producer that swallows the error must not get past the limit either.
      for (;;) {
        try {
          await ctx.reserve({ [key]: 1 });
        } catch {
          return {};
        }
      }
    });
    const { manager } = await open(producer);
    const limits = { aiCalls: 3, voiceChars: 3, costUsd: 3, workMinutes: 5, corrections: 1 };
    await manager.updateSettings({ limits });
    const cycle = await manager.start(team, null);
    await manager.idle();
    expect(cycle.status).toBe('BLOCKED');
    expect(cycle.error).toContain(name);
    expect(cycle.usage[key]).toBe(3);
    expect(cycle.topic?.title).toBe('Pauta');
    expect(producer.ran).toEqual(STEPS.slice(0, 4));
  });

  it('stops when the working time runs out', async () => {
    const producer = new TestProducer((step) =>
      step === 'RENDER' ? forever() : Promise.resolve(undefined),
    );
    const { manager } = await open(producer);
    const limits = { ...manager.settings().limits, workMinutes: 0.002 };
    await manager.updateSettings({ limits });
    const cycle = await manager.start(team, null);
    await manager.idle();
    expect(cycle.status).toBe('BLOCKED');
    expect(cycle.error).toContain('minutos de trabalho');
  });

  it('pauses, resumes on the same step and cancels', async () => {
    let hold = true;
    const producer = new TestProducer((step) =>
      step === 'SCRIPT' && hold ? forever() : Promise.resolve(undefined),
    );
    const { manager } = await open(producer);
    const cycle = await manager.start(team, null);
    await until(() => cycle.status === 'SCRIPTING');
    expect(manager.activity()).toMatchObject([
      { role: 'SCRIPT_WRITER', floorId: 'floor.3', employeeId: 'emp_22' },
    ]);
    await manager.pause(cycle.id);
    expect(cycle.status).toBe('PAUSED');
    expect(manager.activity()).toEqual([]);
    await expect(manager.start(team, null)).rejects.toThrow('já existe');
    hold = false;
    await manager.resume(cycle.id);
    await manager.idle();
    expect(producer.ran.filter((s) => s === 'RESEARCH')).toHaveLength(1);
    expect(cycle.status).toBe('AWAITING_APPROVAL');
    await manager.cancel(cycle.id);
    expect(cycle.status).toBe('CANCELLED');
    await expect(manager.resume(cycle.id)).rejects.toThrow();
    expect(manager.active()).toBeUndefined();
  });

  it('a step that fails stops the video and can be tried again', async () => {
    let broken = true;
    const producer = new TestProducer(async (step) => {
      if (step === 'RENDER' && broken) throw new Error('sem memória');
      return undefined;
    });
    const { manager } = await open(producer);
    const cycle = await manager.start(team, null);
    await manager.idle();
    expect(cycle).toMatchObject({ status: 'FAILED', error: 'sem memória' });
    broken = false;
    await manager.resume(cycle.id);
    await manager.idle();
    expect(cycle).toMatchObject({ status: 'AWAITING_APPROVAL', error: null });
  });

  it('without a producer nothing starts and the schedule cannot be turned on', async () => {
    const { manager } = await open(new NoProducer());
    await expect(manager.start(team, null)).rejects.toThrow('CONTENT_STUDIO_URL');
    await expect(manager.updateSettings({ enabled: true, team })).rejects.toThrow(
      'CONTENT_STUDIO_URL',
    );
    expect(manager.list()).toHaveLength(0);
  });

  it('the rehearsal ends on approval, never published', async () => {
    const source = tempDir();
    const { manager } = await open(new DemoProducer(source, 0));
    await expect(manager.start(team, null)).rejects.toThrow('video.mp4');
    await writeFile(join(source, 'video.mp4'), 'v');
    await writeFile(join(source, 'thumbnail.jpg'), 't');
    await expect(manager.updateSettings({ enabled: true, team })).rejects.toThrow('ensaio');
    const cycle = await manager.start(team, null);
    await manager.idle();
    expect(cycle).toMatchObject({ demo: true, usage: { aiCalls: 0, voiceChars: 0, costUsd: 0 } });
    await manager.approve(cycle.id, cycle.hash as string);
    expect(cycle.status).toBe('COMPLETED');
  });
});

describe('content schedule', () => {
  const at = (iso: string) => new Date(iso);

  it('is every other day at the chosen São Paulo time', () => {
    // 09:00 in São Paulo = 12:00 UTC.
    expect(nextSlot(at('2026-12-22T10:00:00Z'), null, 2, '09:00').toISOString()).toBe(
      '2026-12-22T12:00:00.000Z',
    );
    expect(nextSlot(at('2026-12-22T13:00:00Z'), null, 2, '09:00').toISOString()).toBe(
      '2026-12-23T12:00:00.000Z',
    );
    // Late evening in São Paulo is already the next day in UTC: the local day counts.
    const last = at('2026-12-23T01:30:00Z');
    expect(nextSlot(at('2026-12-23T02:00:00Z'), last, 2, '09:00').toISOString()).toBe(
      '2026-12-24T12:00:00.000Z',
    );
  });

  it('skips missed days instead of catching up', () => {
    const last = at('2026-12-01T12:00:00Z');
    expect(nextSlot(at('2026-12-22T13:00:00Z'), last, 2, '09:00').toISOString()).toBe(
      '2026-12-23T12:00:00.000Z',
    );
  });

  it('starts one video on time, none while another is open, none when too late', async () => {
    let now = at('2026-12-22T10:00:00Z');
    const { manager } = await open(new TestProducer(), tempDir(), () => now);
    await manager.tick();
    expect(manager.list()).toHaveLength(0); // off by default
    await manager.updateSettings({ enabled: true, team });
    expect(manager.settings().nextAt).toBe('2026-12-22T12:00:00.000Z');
    await manager.tick();
    expect(manager.list()).toHaveLength(0);
    now = at('2026-12-22T12:00:20Z');
    await Promise.all([manager.tick(), manager.tick()]);
    await manager.idle();
    expect(manager.list()).toHaveLength(1);
    expect(manager.list()[0]?.startedBy).toBe('SCHEDULE');
    expect(manager.settings().nextAt).toBe('2026-12-24T12:00:00.000Z');
    // Still waiting for the director two days later: skipped, not queued.
    now = at('2026-12-24T12:00:20Z');
    await manager.tick();
    expect(manager.list()).toHaveLength(1);
    expect(manager.settings().nextAt).toBe('2026-12-26T12:00:00.000Z');
    await manager.cancel(manager.list()[0]?.id ?? '');
    // The runner was off at the time: this slot is lost.
    now = at('2026-12-26T18:00:00Z');
    await manager.tick();
    expect(manager.list()).toHaveLength(1);
    expect(manager.settings().nextAt).toBe('2026-12-28T12:00:00.000Z');
  });
});

describe('content HTTP API', () => {
  const closers: (() => void)[] = [];
  afterEach(() => {
    for (const c of closers.splice(0)) c();
  });

  async function serve(producer: ContentProducer = new TestProducer()) {
    const root = tempDir();
    const config = testConfig({
      root,
      bare: '',
      baseUrl: 'file:///x',
      dataDir: join(root, 'data'),
    });
    const store = new RunStore(config.dataDir);
    await store.load();
    const runs = new RunManager(config, store, new FakeEngine());
    const { manager } = await open(producer, config.dataDir);
    const none = undefined;
    const server = createRunnerServer(
      config,
      store,
      runs,
      'fake',
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      manager,
    );
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    closers.push(() => server.close());
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const call = (path: string, body?: unknown, token = API_TOKEN) =>
      fetch(`${base}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    return { call, manager };
  }

  it('makes, shows and approves a video', async () => {
    const { call, manager } = await serve();
    expect((await call('/content', undefined, 'wrong')).status).toBe(401);
    expect((await call('/content/cycles', { team: {} })).status).toBe(400);
    expect((await call('/content/cycles', { team, topic: 'Closures' })).status).toBe(202);
    expect((await call('/content/cycles', { team })).status).toBe(409);
    await manager.idle();
    const view = (await (await call('/content')).json()) as { cycles: ContentCycle[] };
    const [cycle] = view.cycles as [ContentCycle];
    expect(cycle.requestedTopic).toBe('Closures');
    const video = await call(`/content/cycles/${cycle.id}/video`);
    expect(video.headers.get('content-type')).toBe('video/mp4');
    expect(await video.text()).toBe('video 1');
    expect((await call(`/content/cycles/${cycle.id}/video`, undefined, 'wrong')).status).toBe(401);
    expect((await call('/content/cycles/vid_nope/video')).status).toBe(404);
    expect((await call(`/content/cycles/${cycle.id}/approve`, {})).status).toBe(400);
    const wrong = await call(`/content/cycles/${cycle.id}/approve`, { hash: 'b'.repeat(64) });
    expect(wrong.status).toBe(409);
    const ok = await call(`/content/cycles/${cycle.id}/approve`, { hash: cycle.hash });
    expect(ok.status).toBe(200);
    expect(manager.get(cycle.id)?.status).toBe('APPROVED');
  });

  it('validates adjustments, metadata and settings', async () => {
    const { call, manager } = await serve();
    await call('/content/cycles', { team });
    await manager.idle();
    const id = manager.list()[0]?.id;
    const status = async (path: string, body: unknown) => (await call(path, body)).status;
    expect(await status(`/content/cycles/${id}/revise`, { comment: ' ' })).toBe(400);
    expect(await status(`/content/cycles/${id}/revise`, { comment: 'x', from: 'QA' })).toBe(400);
    expect(await status(`/content/cycles/${id}/metadata`, { title: 'a<b', description: '' })).toBe(
      400,
    );
    expect(await status(`/content/cycles/${id}/metadata`, { title: 'Novo', description: '' })).toBe(
      200,
    );
    expect(await status('/content/cycles/nope/cancel', {})).toBe(404);
    expect(await status('/content/settings', { intervalDays: 1 })).toBe(400);
    expect(await status('/content/settings', { time: '25:00' })).toBe(400);
    expect(await status('/content/settings', { publishTime: '7pm' })).toBe(400);
    expect(await status('/content/settings', { limits: { costUsd: 1000 } })).toBe(400);
    const send = (body: object) => status(`/content/cycles/${id}/publish`, { hash: 'x', ...body });
    // Who may watch is never assumed, and only a private video may carry an hour.
    expect(await send({})).toBe(400);
    expect(await send({ visibility: 'unlisted' })).toBe(400);
    expect(await send({ visibility: 'public', publishAt: '2027-01-05T21:00:00Z' })).toBe(400);
    expect(await send({ visibility: 'private', publishAt: 'amanhã' })).toBe(400);
    expect(await status('/content/settings', { intervalDays: 3, time: '18:30' })).toBe(200);
    expect(manager.settings()).toMatchObject({ intervalDays: 3, time: '18:30', enabled: false });
  });
});
