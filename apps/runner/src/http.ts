import { timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { buildActivity } from './activity.ts';
import type { RunnerConfig } from './config.ts';
import { ContentError, type ContentManager } from './content/manager.ts';
import { CONTENT_STEPS, type ContentStepKind } from './content/types.ts';
import { validateMetadata, validateSettings, validateTeam } from './content/validate.ts';
import { type ConversationGateway, TurnError } from './conversation/gateway.ts';
import { conversationProfile } from './conversation/profiles.ts';
import { type ElevenLabsSpeech, MAX_SPEECH_TEXT, SpeechError } from './conversation/speech.ts';
import { validateTurn } from './conversation/validate.ts';
import { isDay, isMonth } from './finance/book.ts';
import type { FinanceManager } from './finance/manager.ts';
import {
  validateBalance,
  validateBudget,
  validateEntry,
  validateExpected,
  validateNote,
  validateRecurring,
  validateUsual,
} from './finance/validate.ts';
import type { FlowManager } from './flow/manager.ts';
import type { FlowStore } from './flow/store.ts';
import { validateFlowRequest } from './flow/validate.ts';
import { redact } from './git.ts';
import { type AccountReader, GitHubError, type RepositoryCreator } from './github-api.ts';
import { buildLedger } from './ledger.ts';
import type { RunManager } from './manager.ts';
import { AgendaError, type MeetingAssistant } from './meeting/assistant.ts';
import type { MeetingManager } from './meeting/manager.ts';
import { type ElevenLabsTokens, SttError } from './meeting/stt.ts';
import {
  validateAgendaInput,
  validateCalendar,
  validateMeeting,
  validateSegments,
} from './meeting/validate.ts';
import type { PlanActionError, PlanManager } from './plan/manager.ts';
import type { PlanStore } from './plan/store.ts';
import { isValidBudget, validatePlanRequest } from './plan/validate.ts';
import type { RunStore } from './store.ts';
import { FINAL_STATUSES, type StoredEvent } from './types.ts';
import { validateRunRequest } from './validate.ts';
import { VISIBILITIES } from './youtube/client.ts';
import { type YouTube, YouTubeError } from './youtube/index.ts';

const MAX_BODY = 256 * 1024;

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function clampInt(raw: string | null, min: number, max: number, fallback: number): number {
  const n = raw === null || raw.trim() === '' ? Number.NaN : Number(raw);
  if (!Number.isInteger(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new Error('corpo grande demais');
    chunks.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null');
}

const REPO_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;

/** Body of `POST /repos`: a new repository for a project (ADR-0017). Never throws. */
export function validateNewRepo(
  body: unknown,
):
  | { ok: true; floorId: string; repo: { name: string; description: string; private: boolean } }
  | { ok: false; error: string } {
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  if (typeof b.floorId !== 'string') return { ok: false, error: 'campo inválido: floorId' };
  if (typeof b.name !== 'string' || !REPO_NAME.test(b.name) || b.name.endsWith('.git')) {
    return { ok: false, error: 'campo inválido: name' };
  }
  const description = b.description ?? '';
  if (typeof description !== 'string' || description.length > 350 || /[\n\r]/.test(description)) {
    return { ok: false, error: 'campo inválido: description' };
  }
  if (b.private !== undefined && typeof b.private !== 'boolean') {
    return { ok: false, error: 'campo inválido: private' };
  }
  return {
    ok: true,
    floorId: b.floorId,
    repo: { name: b.name, description: description.trim(), private: b.private !== false },
  };
}

const PLAN_ERRORS: Record<PlanActionError, string> = {
  NOT_FOUND: 'não encontrado',
  NOT_AWAITING: 'o plano não está esperando aprovação',
  FINISHED: 'o plano já terminou',
  NOT_PAUSED: 'só dá para retomar um plano pausado',
  NOTHING_TO_SKIP: 'não há etapa para pular',
  EPIC_NOT_FOUND: 'épico não encontrado',
  EPIC_NOT_AWAITING: 'o épico não está esperando aprovação',
};

/**
 * `POST /conversations/turn` (ADR-0020): waits for the answer. If the browser goes away
 * (hang up, interrupt), the agent run is cancelled.
 */
async function handleTurn(
  req: IncomingMessage,
  res: ServerResponse,
  gateway: ConversationGateway,
): Promise<void> {
  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    send(res, 400, { error: 'JSON inválido' });
    return;
  }
  const checked = validateTurn(body);
  if (!checked.ok) {
    send(res, 400, { error: checked.error });
    return;
  }
  const gone = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) gone.abort();
  });
  try {
    send(res, 200, await gateway.turn(checked.value, gone.signal));
  } catch (e) {
    if (gone.signal.aborted) return;
    const status = e instanceof TurnError ? e.status : 500;
    send(res, status, { error: e instanceof TurnError ? e.message : 'erro interno' });
  }
}

/**
 * `POST /conversations/speech` (ADR-0020): `{ profileId, text }` → MP3 from ElevenLabs, with
 * the profile's voice. The key stays here. Hanging up cancels the ElevenLabs request.
 */
async function handleSpeech(
  req: IncomingMessage,
  res: ServerResponse,
  speech: ElevenLabsSpeech,
): Promise<void> {
  let body: unknown;
  try {
    body = await readJson(req);
  } catch {
    send(res, 400, { error: 'JSON inválido' });
    return;
  }
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const profile = typeof b.profileId === 'string' ? conversationProfile(b.profileId) : null;
  if (!profile) {
    send(res, 400, { error: 'perfil de conversa desconhecido' });
    return;
  }
  const text = typeof b.text === 'string' ? b.text.replace(/\s+/g, ' ').trim() : '';
  if (!text || text.length > MAX_SPEECH_TEXT) {
    send(res, 400, { error: 'campo inválido: text' });
    return;
  }
  const gone = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) gone.abort();
  });
  try {
    // Streamed (chunked): the browser starts playing while ElevenLabs is still generating.
    const audio = await speech.stream(profile, text, gone.signal);
    res.writeHead(200, { 'content-type': 'audio/mpeg', 'cache-control': 'no-store' });
    const reader = audio.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!res.write(value)) await new Promise<void>((r) => res.once('drain', () => r()));
      }
    } catch {
      // ElevenLabs or the browser hung up mid-way: close what was sent.
    }
    res.end();
  } catch (e) {
    if (gone.signal.aborted) return;
    if (e instanceof SpeechError) send(res, e.status, { error: e.message });
    else send(res, 500, { error: 'erro interno' });
  }
}

const COMMENT_MAX = 5000;

/** The content house (ADR-0025): one video at a time, decided by the director. */
async function handleContent(
  req: IncomingMessage,
  res: ServerResponse,
  path: string,
  content: ContentManager,
): Promise<void> {
  if (path === '/content' && req.method === 'GET') {
    send(res, 200, await content.overview());
    return;
  }
  if (path === '/content/release' && req.method === 'GET') {
    try {
      send(res, 200, await content.release());
    } catch (e) {
      if (!(e instanceof ContentError || e instanceof YouTubeError)) throw e;
      send(res, e.status, { error: e.message });
    }
    return;
  }
  const media = /^\/content\/cycles\/([A-Za-z0-9_-]{1,80})\/(video|thumbnail)$/.exec(path);
  if (media && req.method === 'GET') {
    await sendMedia(res, content.file(media[1] as string, media[2] as 'video' | 'thumbnail'));
    return;
  }
  if (req.method !== 'POST') {
    send(res, 405, { error: 'método não permitido' });
    return;
  }
  let body: Record<string, unknown>;
  try {
    const raw = await readJson(req);
    body = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  } catch {
    send(res, 400, { error: 'JSON inválido' });
    return;
  }
  const invalid = (field: string) => send(res, 400, { error: `campo inválido: ${field}` });
  try {
    if (path === '/content/settings') {
      const checked = validateSettings(body, content.settings());
      if (!checked.ok) send(res, 400, { error: checked.error });
      else send(res, 200, { settings: await content.updateSettings(checked.value) });
      return;
    }
    if (path === '/content/cycles') {
      const team = validateTeam(body.team);
      if (!team.ok) return send(res, 400, { error: team.error });
      const topic = body.topic ?? '';
      if (typeof topic !== 'string' || topic.length > 300) return invalid('topic');
      send(res, 202, { cycle: await content.start(team.value, topic.trim() || null) });
      return;
    }
    const match =
      /^\/content\/cycles\/([A-Za-z0-9_-]{1,80})\/(approve|revise|metadata|reject|pause|resume|cancel|publish|finish)$/.exec(
        path,
      );
    if (!match) return send(res, 404, { error: 'não encontrado' });
    const [, id = '', action] = match;
    if (action === 'approve') {
      if (typeof body.hash !== 'string' || !/^[0-9a-f]{64}$/.test(body.hash)) {
        return invalid('hash');
      }
      send(res, 200, { cycle: await content.approve(id, body.hash) });
    } else if (action === 'publish') {
      if (typeof body.hash !== 'string') return invalid('hash');
      // Never assumed: the director says who may watch.
      const visibility = VISIBILITIES.find((v) => v === body.visibility);
      if (!visibility) return invalid('visibility');
      const { publishAt = null } = body;
      if (publishAt !== null) {
        const ok =
          typeof publishAt === 'string' &&
          /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(publishAt) &&
          Number.isFinite(Date.parse(publishAt));
        if (!ok || visibility !== 'private') return invalid('publishAt');
      }
      const at = publishAt as string | null;
      send(res, 202, { cycle: await content.publish(id, body.hash, visibility, at) });
    } else if (action === 'finish') {
      send(res, 200, { cycle: await content.finish(id) });
    } else if (action === 'revise') {
      const { comment, from = 'SCRIPT' } = body;
      if (typeof comment !== 'string' || !comment.trim() || comment.length > COMMENT_MAX) {
        return invalid('comment');
      }
      if (!CONTENT_STEPS.includes(from as ContentStepKind) || from === 'QA') return invalid('from');
      const cycle = await content.revise(id, comment.trim(), from as ContentStepKind);
      send(res, 200, { cycle });
    } else if (action === 'metadata') {
      const checked = validateMetadata(body);
      if (!checked.ok) return send(res, 400, { error: checked.error });
      const { title, description } = checked.value;
      send(res, 200, { cycle: await content.setMetadata(id, title, description) });
    } else if (action === 'reject') {
      const reason = body.reason ?? '';
      if (typeof reason !== 'string' || reason.length > COMMENT_MAX) return invalid('reason');
      send(res, 200, { cycle: await content.reject(id, reason.trim()) });
    } else if (action === 'pause') send(res, 200, { cycle: await content.pause(id) });
    else if (action === 'resume') send(res, 200, { cycle: await content.resume(id) });
    else send(res, 200, { cycle: await content.cancel(id) });
  } catch (e) {
    if (e instanceof ContentError || e instanceof YouTubeError)
      send(res, e.status, { error: e.message });
    else throw e;
  }
}

/** The channel's account (ADR-0025, stage 4). Tokens never appear in an answer. */
async function handleYouTube(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  path: string,
  youtube: YouTube,
): Promise<void> {
  try {
    if (req.method === 'POST' && path === '/youtube/connect') {
      send(res, 200, { url: youtube.account.consentUrl() });
    } else if (req.method === 'POST' && path === '/youtube/disconnect') {
      send(res, 200, { revoked: await youtube.account.disconnect() });
    } else if (req.method === 'GET' && path === '/youtube/channel') {
      if (!youtube.account.connected) send(res, 409, { error: 'conecte o YouTube primeiro' });
      else send(res, 200, await youtube.insights.channel(url.searchParams.get('refresh') === '1'));
    } else send(res, 404, { error: 'não encontrado' });
  } catch (e) {
    if (e instanceof YouTubeError) send(res, e.status, { error: e.message });
    else throw e;
  }
}

/** The only page the runner draws: where Google sends the director back after the consent. */
async function youtubeCallback(res: ServerResponse, url: URL, youtube: YouTube): Promise<void> {
  let ok = true;
  let message: string;
  try {
    message = `Canal ${(await youtube.account.finish(url.searchParams)).title} conectado.`;
  } catch (e) {
    ok = false;
    message = e instanceof YouTubeError ? e.message : 'não consegui falar com o Google';
  }
  const safe = message.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  res.writeHead(ok ? 200 : 400, {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
    // The address holds the one-time code: it must not travel nor stay anywhere.
    'referrer-policy': 'no-referrer',
    'cache-control': 'no-store',
  });
  res.end(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>YouTube</title>
<body style="font:18px system-ui;background:#0b1020;color:#e8eefc;display:grid;place-items:center;height:90vh;text-align:center">
<div><h1 style="font-size:24px">${ok ? 'Tudo certo' : 'Não conectou'}</h1><p>${safe}</p><p>Pode fechar esta aba e voltar para a empresa.</p></div></body></html>`);
}

/** The app reads it with `fetch` (token in the header) and plays it from memory. */
async function sendMedia(res: ServerResponse, file: string | null): Promise<void> {
  const info = file ? await stat(file).catch(() => null) : null;
  if (!file || !info?.isFile()) {
    send(res, 404, { error: 'não encontrado' });
    return;
  }
  res.writeHead(200, {
    'content-type': file.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg',
    'content-length': info.size,
    'cache-control': 'no-store',
  });
  // The browser may leave mid-download.
  await pipeline(createReadStream(file), res).catch(() => undefined);
}

/**
 * The runner's API for the web app. Everything except `/health` needs
 * `Authorization: Bearer <RUNNER_API_TOKEN>`. Browser calls are limited to the configured
 * origins (CORS). Events stream as Server-Sent Events read with `fetch`, so the token
 * travels in a header, never in the URL.
 */
export function createRunnerServer(
  config: RunnerConfig,
  store: RunStore,
  manager: RunManager,
  engineName: string,
  flows?: { store: FlowStore; manager: FlowManager },
  plans?: { store: PlanStore; manager: PlanManager },
  repos?: RepositoryCreator & Partial<AccountReader>,
  finance?: FinanceManager,
  meetings?: { manager: MeetingManager; stt: ElevenLabsTokens; assistant?: MeetingAssistant },
  conversations?: ConversationGateway,
  speech?: ElevenLabsSpeech,
  content?: ContentManager,
  youtube?: YouTube,
): Server {
  return createServer((req, res) => {
    void handle(req, res).catch(() => {
      if (!res.headersSent) send(res, 500, { error: 'erro interno' });
      else res.end();
    });
  });

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const origin = req.headers.origin;
    if (origin && config.allowedOrigins.includes(origin)) {
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'Origin');
      res.setHeader('access-control-allow-headers', 'authorization, content-type, last-event-id');
      res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
      res.setHeader('access-control-max-age', '600');
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(origin && config.allowedOrigins.includes(origin) ? 204 : 403);
      res.end();
      return;
    }
    const url = new URL(req.url ?? '/', 'http://runner');
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (req.method === 'GET' && path === '/health') {
      send(res, 200, { ok: true, engine: engineName, running: manager.running });
      return;
    }

    // Google cannot send our token: a secret, single-use `state` protects this one instead.
    if (youtube && req.method === 'GET' && path === '/youtube/callback') {
      await youtubeCallback(res, url, youtube);
      return;
    }

    const auth = req.headers.authorization ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!token || !sameSecret(token, config.apiToken)) {
      send(res, 401, { error: 'não autorizado' });
      return;
    }

    if (req.method === 'GET' && path === '/runs') {
      const limit = Math.min(Number(url.searchParams.get('limit')) || 50, 200);
      send(res, 200, { runs: store.list().slice(0, limit) });
      return;
    }
    if (req.method === 'GET' && path === '/activity') {
      const list = buildActivity(
        store.list(),
        flows?.store.list() ?? [],
        (id) => store.eventsOf(id),
        plans?.store.list() ?? [],
      );
      send(res, 200, {
        agents: [...list, ...(content?.activity() ?? [])],
        content: content?.brief() ?? null,
        voiceAlert: content?.voiceAlert() ?? null,
      });
      return;
    }
    if (req.method === 'GET' && path === '/ledger') {
      const days = clampInt(url.searchParams.get('days'), 1, 366, 30);
      const tzOffsetMinutes = clampInt(url.searchParams.get('tzOffset'), -720, 840, 0);
      send(res, 200, buildLedger(store.list(), { now: new Date(), days, tzOffsetMinutes }));
      return;
    }
    if (req.method === 'POST' && path === '/runs') {
      let body: unknown;
      try {
        body = await readJson(req);
      } catch {
        send(res, 400, { error: 'JSON inválido' });
        return;
      }
      const checked = validateRunRequest(body, config.maxTimeoutMinutes);
      if (!checked.ok) {
        send(res, 400, { error: checked.error });
        return;
      }
      if (
        !config.githubTokens[checked.value.floorId] &&
        config.gitBaseUrl === 'https://github.com'
      ) {
        send(res, 409, { error: `sem token do GitHub para ${checked.value.floorId}` });
        return;
      }
      send(res, 202, { run: await manager.submit(checked.value) });
      return;
    }

    // The floor's GitHub account, read with the runner's token (the browser keeps none).
    if (repos?.account && req.method === 'GET' && path === '/github/account') {
      const floor = url.searchParams.get('floorId');
      if (floor !== 'floor.1' && floor !== 'floor.2') {
        send(res, 400, { error: 'campo inválido: floorId' });
        return;
      }
      const token =
        floor === 'floor.1'
          ? (config.githubCreateToken ?? config.githubTokens[floor])
          : config.githubTokens[floor];
      if (!token) {
        send(res, 409, { error: `sem token do GitHub para ${floor} no runner` });
        return;
      }
      try {
        send(res, 200, { account: await repos.account(token) });
      } catch (e) {
        send(res, 502, { error: redact(e instanceof Error ? e.message : String(e), token) });
      }
      return;
    }

    if (repos && req.method === 'POST' && path === '/repos') {
      let body: unknown;
      try {
        body = await readJson(req);
      } catch {
        send(res, 400, { error: 'JSON inválido' });
        return;
      }
      const checked = validateNewRepo(body);
      if (!checked.ok) {
        send(res, 400, { error: checked.error });
        return;
      }
      if (checked.floorId !== 'floor.1') {
        send(res, 409, { error: 'só o 1º andar cria repositórios' });
        return;
      }
      if (!config.githubCreateToken) {
        send(res, 409, { error: 'sem token do GitHub para criar repositórios no 1º andar' });
        return;
      }
      try {
        send(res, 201, { repository: await repos.create(config.githubCreateToken, checked.repo) });
      } catch (e) {
        const message = e instanceof GitHubError ? e.message : 'falha ao criar o repositório';
        send(res, 502, { error: message });
      }
      return;
    }
    if (conversations && req.method === 'POST' && path === '/conversations/turn') {
      await handleTurn(req, res, conversations);
      return;
    }
    if (speech && req.method === 'POST' && path === '/conversations/speech') {
      await handleSpeech(req, res, speech);
      return;
    }
    if (
      meetings &&
      (path === '/meetings' || path.startsWith('/meetings/') || path === '/stt/token')
    ) {
      await handleMeetings(req, res, path, url, meetings);
      return;
    }
    if (content && (path === '/content' || path.startsWith('/content/'))) {
      await handleContent(req, res, path, content);
      return;
    }
    if (youtube && path.startsWith('/youtube/')) {
      await handleYouTube(req, res, url, path, youtube);
      return;
    }
    if (finance && (path === '/finance' || path.startsWith('/finance/'))) {
      await handleFinance(req, res, path, url, finance);
      return;
    }
    if (plans && (path === '/plans' || path.startsWith('/plans/'))) {
      await handlePlans(req, res, path, url, plans);
      return;
    }
    if (flows && (path === '/flows' || path.startsWith('/flows/'))) {
      await handleFlows(req, res, path, url, flows);
      return;
    }

    const match = /^\/runs\/([A-Za-z0-9_-]{1,80})(\/events|\/cancel)?$/.exec(path);
    const run = match ? store.get(match[1] as string) : undefined;
    if (!match || !run) {
      send(res, 404, { error: 'não encontrado' });
      return;
    }
    const action = match[2];
    if (req.method === 'GET' && !action) {
      send(res, 200, { run });
      return;
    }
    if (req.method === 'POST' && action === '/cancel') {
      send(res, 200, { run: await manager.cancel(run.id) });
      return;
    }
    if (req.method === 'GET' && action === '/events') {
      const after = Number(req.headers['last-event-id'] ?? url.searchParams.get('after') ?? 0) || 0;
      if (!(req.headers.accept ?? '').includes('text/event-stream')) {
        send(res, 200, { events: store.eventsOf(run.id, after) });
        return;
      }
      streamEvents(req, res, run.id, after);
      return;
    }
    send(res, 405, { error: 'método não permitido' });
  }

  async function handleFlows(
    req: IncomingMessage,
    res: ServerResponse,
    path: string,
    url: URL,
    flows: { store: FlowStore; manager: FlowManager },
  ): Promise<void> {
    if (path === '/flows' && req.method === 'GET') {
      const projectId = url.searchParams.get('projectId');
      const limit = clampInt(url.searchParams.get('limit'), 1, 200, 50);
      const list = flows.store
        .list()
        .filter((f) => !projectId || f.request.projectId === projectId);
      send(res, 200, { flows: list.slice(0, limit) });
      return;
    }
    if (path === '/flows' && req.method === 'POST') {
      let body: unknown;
      try {
        body = await readJson(req);
      } catch {
        send(res, 400, { error: 'JSON inválido' });
        return;
      }
      const checked = validateFlowRequest(body);
      if (!checked.ok) {
        send(res, 400, { error: checked.error });
        return;
      }
      if (!config.githubTokens[checked.value.floorId]) {
        send(res, 409, { error: `sem token do GitHub para ${checked.value.floorId}` });
        return;
      }
      send(res, 202, { flow: await flows.manager.start(checked.value) });
      return;
    }
    const match = /^\/flows\/([A-Za-z0-9_-]{1,80})(\/approve|\/revise|\/cancel|\/retry)?$/.exec(
      path,
    );
    const flow = match ? flows.store.get(match[1] as string) : undefined;
    if (!match || !flow) {
      send(res, 404, { error: 'não encontrado' });
      return;
    }
    const action = match[2];
    if (req.method === 'GET' && !action) {
      send(res, 200, { flow });
      return;
    }
    if (req.method !== 'POST' || !action) {
      send(res, 405, { error: 'método não permitido' });
      return;
    }
    let result: Awaited<ReturnType<FlowManager['approve']>>;
    if (action === '/approve') result = await flows.manager.approve(flow.id);
    else if (action === '/cancel') result = await flows.manager.cancel(flow.id);
    else if (action === '/retry') result = await flows.manager.retry(flow.id);
    else {
      let body: unknown;
      try {
        body = await readJson(req);
      } catch {
        send(res, 400, { error: 'JSON inválido' });
        return;
      }
      const comment = (body as { comment?: unknown } | null)?.comment;
      if (typeof comment !== 'string' || !comment.trim() || comment.length > 5000) {
        send(res, 400, { error: 'campo inválido: comment' });
        return;
      }
      result = await flows.manager.revise(flow.id, comment.trim());
    }
    if (typeof result === 'string') {
      const message =
        result === 'NOT_AWAITING'
          ? 'o fluxo não está esperando aprovação'
          : result === 'FINISHED'
            ? 'o fluxo já terminou'
            : result === 'NOT_RETRYABLE'
              ? 'só dá para tentar de novo um fluxo que parou ou foi cancelado'
              : 'não encontrado';
      send(res, result === 'NOT_FOUND' ? 404 : 409, { error: message });
      return;
    }
    send(res, 200, { flow: result });
  }

  async function handleMeetings(
    req: IncomingMessage,
    res: ServerResponse,
    path: string,
    url: URL,
    {
      manager,
      stt,
      assistant,
    }: { manager: MeetingManager; stt: ElevenLabsTokens; assistant?: MeetingAssistant },
  ): Promise<void> {
    const reply = (result: unknown, status = 200) => {
      if (result === 'NOT_FOUND') send(res, 404, { error: 'reunião não encontrada' });
      else if (result === 'BAD_STATE')
        send(res, 409, { error: 'a reunião não está nesse momento' });
      else if (result === 'FULL') send(res, 409, { error: 'a transcrição chegou ao limite' });
      else send(res, status, { meeting: result });
    };
    if (path === '/stt/token') {
      if (req.method !== 'POST') return send(res, 405, { error: 'método não permitido' });
      try {
        send(res, 200, await stt.ticket());
      } catch (e) {
        const configured = stt.configured;
        send(res, configured ? 502 : 503, {
          error: e instanceof SttError ? e.message : 'falha ao pedir o token de transcrição',
        });
      }
      return;
    }
    if (path === '/meetings' && req.method === 'GET') {
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit')) || 50));
      send(res, 200, { meetings: manager.list(limit) });
      return;
    }
    let body: unknown = {};
    if (req.method === 'POST') {
      try {
        body = await readJson(req);
      } catch {
        return send(res, 400, { error: 'JSON inválido' });
      }
    }
    if (path === '/meetings/agenda' && req.method === 'POST') {
      if (!assistant) return send(res, 503, { error: 'assistente de reuniões desligado' });
      const checked = validateAgendaInput(body);
      if (!checked.ok) return send(res, 400, { error: checked.error });
      try {
        send(res, 200, { agenda: await assistant.suggestAgenda(checked.value) });
      } catch (e) {
        send(res, 502, { error: e instanceof AgendaError ? e.message : 'falha ao montar a pauta' });
      }
      return;
    }
    if (path === '/meetings' && req.method === 'POST') {
      const checked = validateMeeting(body);
      if (!checked.ok) return send(res, 400, { error: checked.error });
      if (checked.value.floorId !== 'floor.1') {
        return send(res, 409, { error: 'reuniões só no 1º andar' });
      }
      send(res, 201, { meeting: await manager.create(checked.value) });
      return;
    }
    const m =
      /^\/meetings\/(mtg_[A-Za-z0-9-]{1,40})(?:\/(start|segments|end|cancel|calendar|briefing|minutes))?$/.exec(
        path,
      );
    if (!m) return send(res, 404, { error: 'não encontrado' });
    const [, id, action] = m as unknown as [string, string, string | undefined];
    if (!action) {
      if (req.method !== 'GET') return send(res, 405, { error: 'método não permitido' });
      const after = Math.max(0, Number(url.searchParams.get('after')) || 0);
      const meeting = manager.get(id, after);
      return meeting ? send(res, 200, { meeting }) : reply('NOT_FOUND');
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'método não permitido' });
    if (action === 'segments') {
      const checked = validateSegments(body);
      if (!checked.ok) return send(res, 400, { error: checked.error });
      if (checked.value.length === 0) return reply({ count: null });
      const r = await manager.addSegments(id, checked.value);
      if (typeof r === 'string') return reply(r);
      send(res, 200, r);
      return;
    }
    if (action === 'briefing') {
      if (!assistant) return send(res, 503, { error: 'assistente de reuniões desligado' });
      const r = await manager.briefingStarted(id);
      if (typeof r === 'string') {
        if (r === 'BAD_STATE') {
          return send(res, 409, { error: 'o briefing já está sendo escrito ou a reunião acabou' });
        }
        return reply(r);
      }
      const whole = manager.raw(id);
      if (whole) void assistant.briefing(manager, whole);
      return reply(r, 202);
    }
    if (action === 'minutes') {
      if (!assistant) return send(res, 503, { error: 'assistente de reuniões desligado' });
      const r = await manager.minutesStarted(id);
      if (r === 'BAD_STATE') {
        return send(res, 409, {
          error: 'a ata sai depois de encerrar uma reunião com conversa, uma de cada vez',
        });
      }
      if (typeof r === 'string') return reply(r);
      const whole = manager.raw(id);
      if (whole) void assistant.minutes(manager, whole);
      return reply(r, 202);
    }
    if (action === 'calendar') {
      const checked = validateCalendar(body);
      if (!checked.ok) return send(res, 400, { error: checked.error });
      return reply(await manager.setCalendar(id, checked.value));
    }
    if (action === 'end') {
      const ended = await manager.end(id);
      // The minutes start by themselves when the meeting had a conversation.
      const whole = manager.raw(id);
      if (
        typeof ended !== 'string' &&
        assistant &&
        whole &&
        !whole.minutes &&
        whole.segments.length
      ) {
        const started = await manager.minutesStarted(id);
        if (typeof started !== 'string') {
          void assistant.minutes(manager, whole);
          return reply(started);
        }
      }
      return reply(ended);
    }
    reply(action === 'start' ? await manager.start(id) : await manager.cancel(id));
  }

  async function handleFinance(
    req: IncomingMessage,
    res: ServerResponse,
    path: string,
    url: URL,
    finance: FinanceManager,
  ): Promise<void> {
    // The director's local day (the app sends it); UTC when missing.
    const todayOf = (v: unknown) => (isDay(v) ? v : new Date().toISOString().slice(0, 10));
    if (path === '/finance' && req.method === 'GET') {
      const today = todayOf(url.searchParams.get('today'));
      const month = url.searchParams.get('month');
      send(res, 200, await finance.view(isMonth(month) ? month : today.slice(0, 7), today));
      return;
    }
    if (req.method !== 'POST') {
      send(res, 405, { error: 'método não permitido' });
      return;
    }
    let body: Record<string, unknown>;
    try {
      const raw = await readJson(req);
      body = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
    } catch {
      send(res, 400, { error: 'JSON inválido' });
      return;
    }
    const today = todayOf(body.today);
    const reply = (result: unknown, status = 200) => {
      if (result === 'NOT_FOUND') send(res, 404, { error: 'não encontrado' });
      else send(res, status, { ok: true, value: result ?? null });
    };
    const m = /^\/finance\/(entries|recurring)(?:\/([A-Za-z0-9_-]{1,40})(\/delete)?)?$/.exec(path);
    if (m) {
      const [, kind, id, del] = m;
      if (del && id) {
        reply(
          kind === 'entries' ? await finance.deleteEntry(id) : await finance.deleteRecurring(id),
        );
        return;
      }
      if (kind === 'entries') {
        const checked = validateEntry(body);
        if (!checked.ok) return send(res, 400, { error: checked.error });
        if (id) reply(await finance.updateEntry(id, checked.value));
        else reply(await finance.addEntry(checked.value), 201);
        return;
      }
      const checked = validateRecurring(body, today.slice(0, 7));
      if (!checked.ok) return send(res, 400, { error: checked.error });
      if (id) reply(await finance.updateRecurring(id, checked.value, today));
      else reply(await finance.addRecurring(checked.value, today), 201);
      return;
    }
    const known = /^\/finance\/(usuals|notes)(?:\/([A-Za-z0-9_-]{1,40})(\/delete)?)?$/.exec(path);
    if (known) {
      const [, kind, id, del] = known;
      if (id && del) {
        const gone =
          kind === 'usuals' ? await finance.removeUsual(id) : await finance.removeNote(id);
        reply(gone ?? 'NOT_FOUND');
      } else if (kind === 'usuals') {
        const checked = validateUsual(body);
        if (!checked.ok) return send(res, 400, { error: checked.error });
        reply(await finance.setUsual(checked.value, id), id ? 200 : 201);
      } else {
        const checked = validateNote(body);
        if (!checked.ok) return send(res, 400, { error: checked.error });
        reply(await finance.addNote(checked.value), 201);
      }
      return;
    }
    const x = /^\/finance\/expected(?:\/([A-Za-z0-9_-]{1,40})(?:\/(delete|confirm))?)?$/.exec(path);
    if (x) {
      const [, id, action] = x;
      if (id && action === 'delete') {
        reply((await finance.removeExpected(id)) ?? 'NOT_FOUND');
      } else if (id && action === 'confirm') {
        reply(await finance.confirmExpected(id, today));
      } else {
        const checked = validateExpected(body);
        if (!checked.ok) return send(res, 400, { error: checked.error });
        if (id) reply(await finance.updateExpected(id, checked.value));
        else reply(await finance.addExpected(checked.value), 201);
      }
      return;
    }
    if (path === '/finance/balance') {
      const checked = validateBalance(body);
      if (!checked.ok) return send(res, 400, { error: checked.error });
      reply(await finance.setBalance(checked.value, today), 201);
      return;
    }
    const undo = /^\/finance\/balance\/([A-Za-z0-9_-]{1,40})\/delete$/.exec(path);
    if (undo?.[1]) {
      reply(await finance.deleteBalance(undo[1]));
      return;
    }
    if (path === '/finance/budgets') {
      const checked = validateBudget(body);
      if (!checked.ok) return send(res, 400, { error: checked.error });
      reply(await finance.setBudget(checked.value.category, checked.value.monthlyCents));
      return;
    }
    if (path === '/finance/reports') {
      const who = body.accountant as { employeeId?: unknown; agentName?: unknown } | undefined;
      const ok = (v: unknown) => typeof v === 'string' && v.trim() !== '' && v.length <= 80;
      if (!isMonth(body.month)) return send(res, 400, { error: 'campo inválido: month' });
      if (
        !who ||
        !ok(who.employeeId) ||
        !ok(who.agentName) ||
        /[\n<>]/.test(String(who.agentName))
      ) {
        return send(res, 400, { error: 'campo inválido: accountant' });
      }
      const report = await finance.startReport(body.month, today, {
        employeeId: String(who.employeeId),
        agentName: String(who.agentName).trim(),
      });
      if (report === 'REPORT_RUNNING') {
        send(res, 409, { error: 'o Marcos já está fazendo uma análise' });
        return;
      }
      reply(report, 202);
      return;
    }
    send(res, 404, { error: 'não encontrado' });
  }

  async function handlePlans(
    req: IncomingMessage,
    res: ServerResponse,
    path: string,
    url: URL,
    plans: { store: PlanStore; manager: PlanManager },
  ): Promise<void> {
    if (path === '/plans' && req.method === 'GET') {
      const projectId = url.searchParams.get('projectId');
      const limit = clampInt(url.searchParams.get('limit'), 1, 200, 50);
      const list = plans.store
        .list()
        .filter((p) => !projectId || p.request.projectId === projectId);
      send(res, 200, { plans: list.slice(0, limit) });
      return;
    }
    const readBody = async (): Promise<Record<string, unknown> | null> => {
      try {
        const body = await readJson(req);
        return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
      } catch {
        send(res, 400, { error: 'JSON inválido' });
        return null;
      }
    };
    if (path === '/plans' && req.method === 'POST') {
      const body = await readBody();
      if (!body) return;
      const checked = validatePlanRequest(body);
      if (!checked.ok) {
        send(res, 400, { error: checked.error });
        return;
      }
      if (!config.githubTokens[checked.value.floorId]) {
        send(res, 409, { error: `sem token do GitHub para ${checked.value.floorId}` });
        return;
      }
      send(res, 202, { plan: await plans.manager.start(checked.value) });
      return;
    }
    // An epic's architecture and tasks (ADR-0023).
    const epic =
      /^\/plans\/([A-Za-z0-9_-]{1,80})\/epics\/([A-Za-z0-9_-]{1,80})\/(approve|revise)$/.exec(path);
    if (epic && req.method === 'POST') {
      const body = await readBody();
      if (!body) return;
      const [, planId = '', itemId = '', act] = epic;
      let r: Awaited<ReturnType<PlanManager['approveEpic']>>;
      if (act === 'approve') r = await plans.manager.approveEpic(planId, itemId, body.tasks);
      else {
        const comment = body.comment;
        if (typeof comment !== 'string' || !comment.trim() || comment.length > 5000) {
          send(res, 400, { error: 'campo inválido: comment' });
          return;
        }
        r = await plans.manager.reviseEpic(planId, itemId, comment.trim());
      }
      if (typeof r === 'string') {
        send(res, r === 'NOT_FOUND' || r === 'EPIC_NOT_FOUND' ? 404 : 409, {
          error: PLAN_ERRORS[r],
        });
      } else if ('error' in r && !('id' in r)) send(res, 400, { error: r.error });
      else send(res, 200, { plan: r });
      return;
    }
    const match =
      /^\/plans\/([A-Za-z0-9_-]{1,80})(\/approve|\/revise|\/items|\/retry|\/skip|\/budget|\/cancel)?$/.exec(
        path,
      );
    const plan = match ? plans.store.get(match[1] as string) : undefined;
    if (!match || !plan) {
      send(res, 404, { error: 'não encontrado' });
      return;
    }
    const action = match[2];
    if (req.method === 'GET' && !action) {
      send(res, 200, { plan });
      return;
    }
    if (req.method !== 'POST' || !action) {
      send(res, 405, { error: 'método não permitido' });
      return;
    }
    let result: Awaited<ReturnType<PlanManager['editItems']>>;
    if (action === '/approve') result = await plans.manager.approve(plan.id);
    else if (action === '/retry') result = await plans.manager.retry(plan.id);
    else if (action === '/skip') result = await plans.manager.skip(plan.id);
    else if (action === '/cancel') result = await plans.manager.cancel(plan.id);
    else {
      const body = await readBody();
      if (!body) return;
      if (action === '/items') result = await plans.manager.editItems(plan.id, body.items);
      else if (action === '/budget') {
        if (!isValidBudget(body.budgetUsd)) {
          send(res, 400, { error: 'campo inválido: budgetUsd' });
          return;
        }
        result = await plans.manager.setBudget(plan.id, body.budgetUsd);
      } else {
        const comment = body.comment;
        if (typeof comment !== 'string' || !comment.trim() || comment.length > 5000) {
          send(res, 400, { error: 'campo inválido: comment' });
          return;
        }
        result = await plans.manager.revise(plan.id, comment.trim());
      }
    }
    if (typeof result === 'string') {
      send(res, result === 'NOT_FOUND' ? 404 : 409, { error: PLAN_ERRORS[result] });
      return;
    }
    if ('error' in result && !('id' in result)) {
      send(res, 400, { error: result.error });
      return;
    }
    send(res, 200, { plan: result });
  }

  function streamEvents(req: IncomingMessage, res: ServerResponse, id: string, after: number) {
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    const write = (e: StoredEvent) => {
      res.write(`id: ${e.seq}\nevent: agent\ndata: ${JSON.stringify(e)}\n\n`);
      const ended = e.event.kind === 'status' && FINAL_STATUSES.includes(e.event.status);
      if (ended) close();
    };
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 15_000);
    let unsubscribe = () => {};
    const close = () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    };
    for (const e of store.eventsOf(id, after)) write(e);
    if (res.writableEnded) return;
    unsubscribe = store.subscribe(id, write);
    req.on('close', close);
  }
}
