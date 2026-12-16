import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { RunnerConfig } from './config.ts';
import { buildLedger } from './ledger.ts';
import type { RunManager } from './manager.ts';
import type { RunStore } from './store.ts';
import { FINAL_STATUSES, type StoredEvent } from './types.ts';
import { validateRunRequest } from './validate.ts';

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
