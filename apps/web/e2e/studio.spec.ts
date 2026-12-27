import { expect, type Page, type Route, test } from '@playwright/test';
import { openApp } from './setup.ts';

/**
 * 3rd floor (ADR-0025): the channel's content house. The runner is a stand-in answered by
 * page.route; no video is made and nothing is published.
 */
const RUNNER = 'http://127.0.0.1:8787';
const TOKEN = 'e2e-runner-token-0123456789abcdef0123456789';
const HASH = 'a'.repeat(64);
const KINDS = [
  'RESEARCH',
  'TOPIC',
  'SCRIPT',
  'STORYBOARD',
  'PRODUCTION',
  'THUMBNAIL',
  'RENDER',
  'QA',
];
const VOICE = {
  configured: true,
  credits: {
    tier: 'starter',
    status: 'active',
    used: 28_500,
    limit: 30_000,
    remaining: 1500,
    resetsAt: '2027-01-02T21:39:22.000Z',
    canExceed: false,
    unitPrice: { amount: 0.0002, currency: 'USD' },
  },
  error: null,
  checkedAt: null,
  perVideo: { credits: 750, measured: true, price: { amount: 0.15, currency: 'USD' } },
  videosLeft: 2,
  low: true,
};
const LIMITS = { aiCalls: 12, voiceChars: 6000, costUsd: 5, workMinutes: 90, corrections: 2 };

type Json = Record<string, unknown>;

/** A tiny runner: holds one video and applies the director's decisions. */
async function standIn(page: Page, unavailable: string | null = null, voice: Json | null = null) {
  const posts: Array<{ path: string; body: Json }> = [];
  const cycles: Json[] = [];
  let free = true;
  let youtube: Json = { configured: true, connected: false, channel: null, error: null };
  let team: Record<string, { employeeId: string; agentName: string }> = {};
  const settings: Json = { enabled: false, intervalDays: 2, time: '09:00', nextAt: null };
  settings.limits = LIMITS;
  const at = '2026-12-22T12:00:00.000Z';
  const steps = (running: string | null, done: boolean) => {
    const now = running ? KINDS.indexOf(running) : KINDS.length;
    return KINDS.map((kind, i) => ({
      kind,
      status: done || i < now ? 'DONE' : i === now ? 'RUNNING' : 'PENDING',
      attempts: 1,
      startedAt: at,
      finishedAt: null,
      note: null,
    }));
  };
  const ready = (c: Json) =>
    Object.assign(c, {
      status: 'AWAITING_APPROVAL',
      steps: steps(null, true),
      topic: { title: 'Closures', reason: 'Dúvida comum', references: [] },
      video: { version: 1, title: 'Closures em 30 s', description: 'd', durationSeconds: 30 },
      hash: HASH,
      qa: { passed: true, checks: [{ name: 'Duração', ok: true, detail: '30 s' }] },
    });
  await page.route(`${RUNNER}/**`, async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path === '/health')
      return route.fulfill({ json: { ok: true, engine: 'fake', running: 0 } });
    expect(req.headers().authorization).toBe(`Bearer ${TOKEN}`);
    const cycle = cycles[0];
    const open = cycle && !['COMPLETED', 'REJECTED', 'CANCELLED'].includes(String(cycle.status));
    if (path === '/activity') {
      const agents =
        open && cycle.status === 'SCRIPTING'
          ? [
              {
                employeeId: team.SCRIPT_WRITER?.employeeId,
                floorId: 'floor.3',
                agentName: team.SCRIPT_WRITER?.agentName,
                role: 'SCRIPT_WRITER',
                runId: 'v:SCRIPT',
                status: 'RUNNING',
                summary: 'Roteiro · Closures',
                detail: null,
                since: at,
              },
            ]
          : [];
      const content = open
        ? { id: cycle.id, status: cycle.status, title: 'Closures', demo: false }
        : null;
      return route.fulfill({
        json: {
          agents,
          content,
          voiceAlert: voice ? { remaining: 1500, videosLeft: 2 } : null,
        },
      });
    }
    if (path === '/content') {
      const producer = { demo: false, unavailable };
      return route.fulfill({
        json: { voice, producer, publishing: youtube, settings, cycles },
      });
    }
    if (path === '/content/release') {
      const suggestedAt = '2027-01-05T21:00:00.000Z';
      return route.fulfill({ json: { now: free, blockedBy: free ? null : at, suggestedAt } });
    }
    if (path === '/youtube/connect') {
      return route.fulfill({ json: { url: 'https://accounts.google.com/o/oauth2/v2/auth?x=1' } });
    }
    if (path === '/youtube/channel') {
      const picture = 'https://i.ytimg.com/vi/v/mqdefault.jpg';
      const video = {
        ...{ id: 'v', title: 'baNaNa', thumbnail: picture },
        ...{ publishedAt: at, privacy: 'public', views: 812 },
      };
      return route.fulfill({
        json: {
          ...{ subscribers: 9, views: 1234, videoCount: 1, analyticsError: null, checkedAt: at },
          lessons: ['Um vídeo típico do canal tem 812 visualizações.'],
          videos: [{ ...video, likes: 3, comments: 1, watchedPercent: 61.4, subscribers: 2 }],
        },
      });
    }
    if (path.endsWith('/video') || path.endsWith('/thumbnail')) {
      const contentType = path.endsWith('/video') ? 'video/mp4' : 'image/jpeg';
      return route.fulfill({ body: 'x', contentType });
    }
    if (req.method() === 'POST' && path.startsWith('/content/')) {
      const body = (req.postDataJSON() ?? {}) as Json;
      posts.push({ path, body });
      if (path === '/content/cycles') {
        team = body.team as typeof team;
        cycles.unshift({
          id: `vid_${cycles.length + 1}`,
          createdAt: at,
          updatedAt: at,
          status: 'SCRIPTING',
          demo: false,
          startedBy: 'DIRECTOR',
          requestedTopic: body.topic || null,
          topic: null,
          script: null,
          steps: steps('SCRIPT', false),
          video: null,
          hash: null,
          approval: null,
          qa: null,
          comment: null,
          usage: { aiCalls: 1, voiceChars: 0, costUsd: 0.1, workMs: 0, corrections: 0 },
          limits: LIMITS,
          error: null,
          log: [{ at, text: 'Começou a pedido do diretor.' }],
        });
      } else if (path === '/content/settings') Object.assign(settings, body);
      else if (cycle) {
        const status = {
          approve: 'APPROVED',
          revise: 'SCRIPTING',
          reject: 'REJECTED',
          pause: 'PAUSED',
          resume: 'SCRIPTING',
          cancel: 'CANCELLED',
          publish: 'UPLOADED',
          finish: 'COMPLETED',
        }[path.split('/').pop() ?? ''];
        if (status) cycle.status = body.publishAt ? 'SCHEDULED' : status;
        if (status === 'APPROVED') cycle.approval = { hash: HASH, at };
        if (status === 'UPLOADED') {
          const { publishAt = null } = body;
          cycle.upload = {
            ...{ channelTitle: 'NaN Sentido', videoId: 'abc123', uploadedAt: at, error: null },
            ...{
              privacy: body.visibility,
              publishAt,
              processing: 'succeeded',
              publishedAt: null,
            },
            ...{ thumbnail: 'DONE', thumbnailError: null },
          };
        }
      }
      return route.fulfill({ json: { cycle: cycles[0], settings } });
    }
    return route.fulfill({ json: {} });
  });
  return {
    posts,
    busy: () => {
      free = false;
    },
    free: () => {
      free = true;
    },
    finish: () => cycles[0] && ready(cycles[0]),
    consent: () => {
      const channel = { id: 'UC', title: 'NaN Sentido', handle: '@nansentido' };
      youtube = { ...youtube, connected: true, analytics: true, channel };
    },
  };
}

async function open(page: Page, floor = 'floor.3') {
  await page.addInitScript(
    ([url, token]) =>
      localStorage.setItem(
        'empresa-virtual/vault/floor.1/runner.connection',
        JSON.stringify({ url, token }),
      ),
    [RUNNER, TOKEN] as const,
  );
  await openApp(page, { demo: false, tab: 'team', floor });
}

test('the 3rd floor has its own rooms, set and team', async ({ page }) => {
  await openApp(page, { demo: false, tab: 'team' });
  await page.getByTestId('floor-floor.3').click();
  const list = page.getByTestId('employee-list');
  await expect(list).toContainText('Helena Duarte');
  await expect(list).toContainText('Isabela Rocha');
  await expect(list).not.toContainText('Danielly Laise');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const ids = new Set<string>();
        const w = window as unknown as {
          __scene?: { traverse: (f: (o: { userData?: { entityId?: string } }) => void) => void };
        };
        w.__scene?.traverse((o) => o.userData?.entityId && ids.add(o.userData.entityId));
        return ['f3.room.studio', 'f3.camera', 'f3.backdrop', 'room.reception'].map((i) =>
          ids.has(i),
        );
      }),
    )
    .toEqual([true, true, true, false]);
  await page.getByTestId('cam-room').selectOption('f3.room.studio');
  await expect(page.getByTestId('content-offline')).toBeVisible();
  // Its connections are neither GitHub nor calendars, only the runner and YouTube.
  await page.getByTestId('dock-connections').click();
  await expect(page.getByTestId('floor3-connections-note')).toBeVisible();
});

test('produce, watch, ask for a change, pause and approve one video', async ({ page }) => {
  test.slow();
  const runner = await standIn(page);
  await open(page);
  await page.getByTestId('cam-room').selectOption('f3.room.studio');
  await page.getByTestId('content-open').click();
  await page.getByTestId('studio-topic').fill('Closures');
  await page.getByTestId('studio-start').click();

  await expect(page.getByTestId('studio-status')).toHaveText('Escrevendo o roteiro');
  await expect(page.getByTestId('studio-step-SCRIPT')).toHaveAttribute('data-status', 'RUNNING');
  await expect(page.getByTestId('studio-step-SCRIPT')).toContainText('Camila Torres');
  await expect(page.getByTestId('studio-approve')).toHaveCount(0);
  const started = runner.posts[0]?.body as { topic: string; team: Json };
  expect(started.topic).toBe('Closures');
  expect(Object.keys(started.team)).toHaveLength(9);
  // The writer's avatar is the one at work.
  await expect(page.getByTestId('agent-bubble')).toContainText('Roteiro · Closures', {
    timeout: 15_000,
  });

  await page.getByTestId('studio-pause').click();
  await expect(page.getByTestId('studio-status')).toHaveText('Pausado');
  await page.getByTestId('studio-resume').click();
  await expect(page.getByTestId('studio-status')).toHaveText('Escrevendo o roteiro');

  runner.finish();
  await expect(page.getByTestId('studio-status')).toHaveText('Esperando você');
  await expect(page.getByTestId('studio-video')).toBeVisible();
  await expect(page.getByTestId('studio-qa')).toContainText('passou');
  // An unsaved title cannot be approved by accident.
  await page.getByTestId('studio-title').fill('Outro título');
  await expect(page.getByTestId('studio-approve')).toBeDisabled();
  await page.getByTestId('studio-title').fill('Closures em 30 s');

  await page.getByTestId('studio-revise').click();
  await page.getByTestId('studio-comment').fill('Gancho mais forte');
  await page.getByTestId('studio-from').selectOption('STORYBOARD');
  await page.getByTestId('studio-send-revise').click();
  await expect(page.getByTestId('studio-status')).toHaveText('Escrevendo o roteiro');
  expect(runner.posts.at(-1)).toEqual({
    path: '/content/cycles/vid_1/revise',
    body: { comment: 'Gancho mais forte', from: 'STORYBOARD' },
  });

  runner.finish();
  await page.getByTestId('studio-approve').click();
  await expect(page.getByTestId('studio-approved')).toContainText('nada foi publicado');
  expect(runner.posts.at(-1)).toEqual({
    path: '/content/cycles/vid_1/approve',
    body: { hash: HASH },
  });
});

test('a finished video calls the director from any floor', async ({ page }) => {
  const runner = await standIn(page);
  await open(page);
  await page.getByTestId('cam-room').selectOption('f3.room.screening');
  await page.getByTestId('content-open').click();
  await page.getByTestId('studio-start').click();
  await expect(page.getByTestId('studio-status')).toBeVisible();
  runner.finish();
  await expect(page.getByTestId('studio-status')).toHaveText('Esperando você');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('room-attention')).toBeVisible();
  await page.getByTestId('floor-floor.1').click();
  await expect(page.getByTestId('attention-bar')).toContainText('espera sua aprovação');
  await page.getByTestId('attention-open').click();
  await expect(page.getByTestId('studio-approve')).toBeEnabled();
  await expect(page.getByTestId('floor-floor.3')).toHaveAttribute('aria-pressed', 'true');
});

test('says why nothing can start and keeps schedule and limits', async ({ page }) => {
  const runner = await standIn(page, 'falta escolher a voz do canal (ELEVENLABS_VOICE_CHANNEL)');
  await open(page);
  await page.getByTestId('cam-room').selectOption('f3.room.newsroom');
  await page.getByTestId('content-open').click();
  await expect(page.getByTestId('studio-unavailable')).toContainText('voz do canal');
  await expect(page.getByTestId('studio-start')).toBeDisabled();
  await page.getByTestId('studio-tab-schedule').click();
  await expect(page.getByTestId('studio-schedule-state')).toContainText('Desligada');
  await expect(page.getByTestId('studio-schedule-toggle')).toBeDisabled();
  await page.getByTestId('studio-days').fill('3');
  await page.getByTestId('studio-limit-costUsd').fill('2.5');
  await page.getByTestId('studio-save-settings').click();
  await expect
    .poll(() => runner.posts.at(-1)?.body)
    .toEqual({
      ...{ intervalDays: 3, time: '09:00', publishTime: '18:00' },
      limits: { ...LIMITS, costUsd: 2.5 },
    });
});

test('shows the voice credits, the cost of a video and warns in time', async ({ page }) => {
  await standIn(page, null, VOICE);
  await open(page, 'floor.1');
  await expect(page.getByTestId('attention-bar')).toContainText(
    'créditos da ElevenLabs dão para 2 vídeos',
  );
  await page.getByTestId('attention-open').click();
  await expect(page.getByTestId('studio-voice-left')).toHaveText('1.500');
  await expect(page.getByTestId('studio-voice-cost')).toContainText('750 créditos');
  await expect(page.getByTestId('studio-voice-videos')).toContainText('Dá para 2 vídeos');
  await expect(page.getByTestId('studio-voice')).toContainText('Hora de pôr créditos');
});

test('connects the channel, publishes the approved video and shows the summary', async ({
  page,
}) => {
  test.slow();
  const runner = await standIn(page);
  const pixel =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  await page.route('https://i.ytimg.com/**', (r) =>
    r.fulfill({ body: Buffer.from(pixel, 'base64'), contentType: 'image/png' }),
  );
  await page.route('https://accounts.google.com/**', (r) => r.fulfill({ body: 'Google' }));
  await open(page);
  await page.getByTestId('dock-connections').click();
  await expect(page.getByTestId('youtube-status')).toHaveText('Desconectado');
  const popup = page.waitForEvent('popup');
  await page.getByTestId('youtube-connect').click();
  await (await popup).waitForURL('https://accounts.google.com/**');
  await expect(page.getByTestId('youtube-status')).toHaveText('Esperando o Google…');
  runner.consent();
  await expect(page.getByTestId('youtube-channel')).toContainText('NaN Sentido');
  await page.keyboard.press('Escape');

  await page.getByTestId('cam-room').selectOption('f3.room.studio');
  await page.getByTestId('content-open').click();
  await page.getByTestId('studio-start').click();
  await expect(page.getByTestId('studio-status')).toHaveText('Escrevendo o roteiro');
  runner.finish();
  await expect(page.getByTestId('studio-approve')).toBeVisible();
  await expect(page.getByTestId('studio-upload')).toHaveCount(0);
  await page.getByTestId('studio-approve').click();
  // Approving sends nothing: it takes a second, explicit yes.
  await page.getByTestId('studio-upload-send').click();
  await expect(page.getByTestId('studio-upload-confirm')).toContainText('privado');
  await page.getByRole('button', { name: 'Agora não' }).click();
  // Too close to another release: public is refused, and an hour is suggested.
  runner.busy();
  await page.getByTestId('studio-upload-public').click();
  await expect(page.getByTestId('studio-upload-too-close')).toContainText('2 dias');
  await expect(page.getByTestId('studio-upload-yes')).toBeDisabled();
  await page.getByRole('button', { name: 'Agora não' }).click();
  await page.getByTestId('studio-upload-schedule').click();
  await expect(page.getByTestId('studio-upload-at')).toHaveValue('2027-01-05T18:00');
  await expect(page.getByTestId('studio-upload-yes')).toBeEnabled();
  await page.getByRole('button', { name: 'Agora não' }).click();
  runner.free();
  await page.getByTestId('studio-upload-public').click();
  await expect(page.getByTestId('studio-upload-confirm')).toContainText('Qualquer pessoa');
  expect(runner.posts.at(-1)?.path).toBe('/content/cycles/vid_1/approve');
  await page.getByTestId('studio-upload-yes').click();
  await expect(page.getByTestId('studio-status')).toHaveText('No YouTube');
  expect(runner.posts.at(-1)).toEqual({
    path: '/content/cycles/vid_1/publish',
    body: { hash: HASH, visibility: 'public' },
  });
  await expect(page.getByTestId('studio-uploaded')).toContainText('público');
  await expect(page.getByTestId('studio-upload-link')).toHaveAttribute(
    'href',
    'https://studio.youtube.com/video/abc123/edit',
  );
  await expect(page.getByTestId('studio-reject')).toHaveCount(0);
  await page.getByTestId('studio-tab-channel').click();
  await expect(page.getByTestId('channel-summary')).toContainText('9Inscritos');
  await expect(page.getByTestId('channel-video').locator('img')).toBeVisible();
  await expect(page.getByTestId('channel-tab')).toContainText('61%');
  await expect(page.getByTestId('channel-lessons')).toContainText('típico');
  await page.getByTestId('studio-tab-video').click();
  await page.getByTestId('studio-upload-finish').click();

  // The next one goes out by itself: the slot is free, and the hour stays on screen.
  await page.getByTestId('studio-start').click();
  runner.finish();
  await page.getByTestId('studio-approve').click();
  await page.getByTestId('studio-upload-schedule').click();
  await expect(page.getByTestId('studio-upload-at')).toHaveValue('2027-01-05T18:00');
  await page.getByTestId('studio-upload-at').fill('2027-01-06T19:30');
  await page.getByTestId('studio-upload-yes').click();
  await expect(page.getByTestId('studio-scheduled')).toContainText('06/01, 19:30');
  expect(runner.posts.at(-1)?.body).toEqual({
    ...{ hash: HASH, visibility: 'private', publishAt: '2027-01-06T22:30:00.000Z' },
  });
  await expect(page.getByTestId('studio-start')).toBeVisible();
});
