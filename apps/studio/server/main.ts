import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkBoard } from '../src/board/check.ts';
import { GUIDE } from '../src/board/guide.ts';
import { SAMPLE, SAMPLE_NARRATION } from '../src/board/sample.ts';
import type { Example, VideoInput } from '../src/board/types.ts';
import type { Word } from '../src/lib/words.ts';
import type { VideoCheck } from './check-video.ts';
import { Renderer, ROOT } from './render.ts';
import { runExample } from './sandbox.ts';

/**
 * The video studio's service (ADR-0025, stage 3): runs examples, checks boards, draws them.
 * It has no secrets and needs no internet; only the runner talks to it, on a private network.
 */
const MAX_BODY = 16 * 1024 * 1024;
const JOB_LIMIT_MS = 40 * 60_000;
const KEEP_JOBS = 3;

interface Job {
  id: string;
  kind: 'stills' | 'video';
  status: 'RUNNING' | 'DONE' | 'FAILED';
  error: string | null;
  dir: string;
  controller: AbortController;
  files: Record<string, string>;
  times: number[];
  seconds: number;
  checks: VideoCheck[];
  ms: number;
}

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  // A web page cannot send this type to another origin without permission.
  if (!req.headers['content-type']?.startsWith('application/json')) {
    throw new HttpError(415, 'envie JSON');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, 'pedido grande demais');
    chunks.push(c as Buffer);
  }
  try {
    const v: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) return v as never;
  } catch {
    // Falls through.
  }
  throw new HttpError(400, 'JSON inválido');
}

const isTime = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 180;

/** Words in order, at most three minutes: the duration of the render comes from here. */
export function readWords(raw: unknown): Word[] {
  if (!Array.isArray(raw) || raw.length < 5 || raw.length > 600) {
    throw new HttpError(400, 'words inválido');
  }
  let last = 0;
  return raw.map((w: Record<string, unknown> | null) => {
    const ok =
      w &&
      typeof w.text === 'string' &&
      w.text !== '' &&
      w.text.length <= 60 &&
      isTime(w.start) &&
      isTime(w.end) &&
      w.start >= last &&
      w.end >= w.start;
    if (!ok) throw new HttpError(400, 'words inválido');
    last = w.start as number;
    return { text: w.text as string, start: w.start as number, end: w.end as number };
  });
}

function readExamples(raw: unknown): Example[] {
  if (!Array.isArray(raw) || raw.length > 6) throw new HttpError(400, 'examples inválido');
  return raw.map((e: Record<string, unknown> | null) => {
    if (!e || ![e.id, e.code, e.output].every((x) => typeof x === 'string' && x.length <= 4100)) {
      throw new HttpError(400, 'examples inválido');
    }
    return { id: e.id as string, code: e.code as string, output: e.output as string };
  });
}

function readInput(body: Record<string, unknown>): VideoInput {
  const words = readWords(body.words);
  const examples = readExamples(body.examples);
  const problems = checkBoard(body.board, words, examples);
  if (problems.length) throw new HttpError(422, problems.join('\n'));
  return { board: body.board as VideoInput['board'], words, examples };
}

export function createStudioServer(renderer: Renderer, workDir: string): Server {
  const jobs = new Map<string, Job>();
  const busy = () => [...jobs.values()].some((j) => j.status === 'RUNNING');

  async function start(kind: Job['kind'], input: VideoInput, voice: Buffer | null): Promise<Job> {
    if (busy()) throw new HttpError(409, 'o estúdio já está renderizando');
    const id = randomUUID();
    const job: Job = {
      id,
      kind,
      status: 'RUNNING',
      error: null,
      dir: join(workDir, id),
      controller: new AbortController(),
      files: {},
      times: [],
      seconds: 0,
      checks: [],
      ms: 0,
    };
    jobs.set(id, job);
    const began = Date.now();
    const timer = setTimeout(() => job.controller.abort(), JOB_LIMIT_MS);
    const work = async () => {
      await mkdir(job.dir, { recursive: true });
      const { signal } = job.controller;
      if (kind === 'stills') {
        const r = await renderer.stills(job.dir, input, signal);
        job.files = { sheet: r.file };
        job.times = r.times;
        return;
      }
      const voiceFile = voice ? join(job.dir, 'voice.mp3') : null;
      if (voiceFile && voice) await writeFile(voiceFile, voice);
      const r = await renderer.video(job.dir, input, voiceFile, signal);
      job.files = { video: r.video, thumbnail: r.thumbnail };
      job.seconds = r.seconds;
      job.checks = r.checks;
    };
    void work()
      .then(() => {
        job.status = 'DONE';
      })
      .catch((e: unknown) => {
        job.status = 'FAILED';
        job.error = e instanceof Error ? e.message : String(e);
      })
      .finally(async () => {
        clearTimeout(timer);
        job.ms = Date.now() - began;
        for (const old of [...jobs.values()].slice(0, -KEEP_JOBS)) {
          jobs.delete(old.id);
          await rm(old.dir, { recursive: true, force: true }).catch(() => undefined);
        }
      });
    return job;
  }

  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };
  const publicJob = (j: Job) => ({
    id: j.id,
    kind: j.kind,
    status: j.status,
    error: j.error,
    times: j.times,
    seconds: j.seconds,
    checks: j.checks,
    ms: j.ms,
  });

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const path = new URL(req.url ?? '/', 'http://studio').pathname;
    const key = `${req.method} ${path}`;
    if (key === 'GET /health') return send(res, 200, { ok: true, busy: busy() });
    if (key === 'GET /guide') {
      return send(res, 200, { guide: GUIDE, sample: { ...SAMPLE, narration: SAMPLE_NARRATION } });
    }
    if (key === 'POST /examples') {
      const { examples } = await readJson(req);
      if (!Array.isArray(examples) || examples.length > 6) {
        throw new HttpError(400, 'examples inválido');
      }
      const results = [];
      for (const code of examples) {
        if (typeof code !== 'string') throw new HttpError(400, 'examples inválido');
        results.push(await runExample(code));
      }
      return send(res, 200, { results });
    }
    if (key === 'POST /check') {
      const body = await readJson(req);
      const words = readWords(body.words);
      return send(res, 200, {
        problems: checkBoard(body.board, words, readExamples(body.examples)),
      });
    }
    if (key === 'POST /stills') {
      return send(res, 202, publicJob(await start('stills', readInput(await readJson(req)), null)));
    }
    if (key === 'POST /videos') {
      const body = await readJson(req);
      const input = readInput(body);
      const { voice } = body;
      if (voice !== null && typeof voice !== 'string') throw new HttpError(400, 'voice inválido');
      const audio = voice === null ? null : Buffer.from(voice, 'base64');
      return send(res, 202, publicJob(await start('video', input, audio)));
    }
    const m = /^\/jobs\/([0-9a-f-]{36})(?:\/(sheet|video|thumbnail))?$/.exec(path);
    const job = m?.[1] ? jobs.get(m[1]) : undefined;
    if (!job) throw new HttpError(404, 'não encontrado');
    if (req.method === 'DELETE' && !m?.[2]) {
      job.controller.abort();
      return send(res, 200, { ok: true });
    }
    if (req.method !== 'GET') throw new HttpError(405, 'método inválido');
    if (!m?.[2]) return send(res, 200, publicJob(job));
    const file = job.files[m[2]];
    if (!file) throw new HttpError(404, 'não encontrado');
    res.writeHead(200, {
      'content-type': m[2] === 'video' ? 'video/mp4' : 'image/jpeg',
      'content-length': (await stat(file)).size,
    });
    createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res);
  }

  return createServer((req, res) => {
    route(req, res).catch((e: unknown) => {
      if (res.headersSent) return void res.destroy();
      const status = e instanceof HttpError ? e.status : 500;
      send(res, status, { error: e instanceof Error ? e.message : 'erro' });
    });
  });
}

function defaultChrome(): string | null {
  if (process.env.CHROME) return process.env.CHROME;
  const windows = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  return process.platform === 'win32' && existsSync(windows) ? windows : null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const work = resolve(process.env.STUDIO_WORK_DIR ?? join(ROOT, 'out', 'studio'));
  const bundleDir = resolve(process.env.STUDIO_BUNDLE_DIR ?? join(work, 'bundle'));
  const renderer = new Renderer({
    bundleDir,
    chrome: defaultChrome(),
    concurrency: Math.max(1, Number(process.env.STUDIO_CONCURRENCY) || 2),
  });
  // A bundle made by an older start may not match the code. The image ships its own.
  if (!process.env.STUDIO_BUNDLE_DIR) await rm(bundleDir, { recursive: true, force: true });
  await rm(join(work, 'jobs'), { recursive: true, force: true });
  await renderer.bundle(new AbortController().signal);
  const host = process.env.STUDIO_HOST ?? '127.0.0.1';
  const port = Number(process.env.STUDIO_PORT) || 8790;
  createStudioServer(renderer, join(work, 'jobs')).listen(port, host, () =>
    console.log(`[studio] ouvindo em ${host}:${port}`),
  );
}
