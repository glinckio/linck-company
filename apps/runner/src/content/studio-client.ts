import { writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Word } from './narration.ts';

export interface Example {
  id: string;
  code: string;
  output: string;
}
/** The board is the studio's format; the runner only carries it. */
export type Board = Record<string, unknown>;
export interface VideoInput {
  board: Board;
  words: Word[];
  examples: Example[];
}
export interface VideoCheck {
  name: string;
  ok: boolean;
  detail: string;
}
interface StudioJob {
  id: string;
  status: 'RUNNING' | 'DONE' | 'FAILED';
  error: string | null;
  times: number[];
  seconds: number;
  checks: VideoCheck[];
  ms: number;
}

/** Talks to `apps/studio` (examples, checks, pictures, render) over the private network. */
export class StudioClient {
  private readonly url: string;
  private readonly pollMs: number;
  constructor(url: string, pollMs = 1500) {
    this.url = url;
    this.pollMs = pollMs;
  }

  async alive(): Promise<boolean> {
    return fetch(`${this.url}/health`, { signal: AbortSignal.timeout(3000) }).then(
      (r) => r.ok,
      () => false,
    );
  }

  private async call<T>(
    method: string,
    path: string,
    signal: AbortSignal | null,
    body?: unknown,
  ): Promise<T> {
    let res: Response;
    try {
      res = await fetch(this.url + path, {
        method,
        ...(signal ? { signal } : {}),
        ...(body === undefined
          ? {}
          : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
      });
    } catch (e) {
      if (signal?.aborted) throw e;
      throw new Error('o estúdio de vídeo não respondeu');
    }
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(`estúdio: ${data.error ?? res.status}`);
    return data as T;
  }

  guide(signal: AbortSignal) {
    return this.call<{ guide: string; sample: Record<string, unknown> }>('GET', '/guide', signal);
  }

  async runExamples(codes: string[], signal: AbortSignal) {
    const r = await this.call<{ results: Array<{ output: string; error: string | null }> }>(
      'POST',
      '/examples',
      signal,
      { examples: codes },
    );
    return r.results;
  }

  async check(input: VideoInput, signal: AbortSignal): Promise<string[]> {
    return (await this.call<{ problems: string[] }>('POST', '/check', signal, input)).problems;
  }

  /** Contact sheet saved at `file`; returns the second of each picture. */
  async stills(input: VideoInput, file: string, signal: AbortSignal): Promise<number[]> {
    const job = await this.job('/stills', input, signal);
    await this.download(job.id, 'sheet', file, signal);
    return job.times;
  }

  async video(
    input: VideoInput,
    voice: Buffer | null,
    files: { video: string; thumbnail: string },
    signal: AbortSignal,
  ): Promise<{ seconds: number; checks: VideoCheck[]; ms: number }> {
    const job = await this.job(
      '/videos',
      { ...input, voice: voice?.toString('base64') ?? null },
      signal,
    );
    await this.download(job.id, 'video', files.video, signal);
    await this.download(job.id, 'thumbnail', files.thumbnail, signal);
    return { seconds: job.seconds, checks: job.checks, ms: job.ms };
  }

  private async download(id: string, name: string, file: string, signal: AbortSignal) {
    const res = await fetch(`${this.url}/jobs/${id}/${name}`, { signal });
    if (!res.ok) throw new Error(`estúdio: arquivo ${name} não veio`);
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
  }

  private async job(path: string, body: unknown, signal: AbortSignal): Promise<StudioJob> {
    const { id } = await this.call<StudioJob>('POST', path, signal, body);
    try {
      for (;;) {
        await sleep(this.pollMs, undefined, { signal });
        const job = await this.call<StudioJob>('GET', `/jobs/${id}`, signal);
        if (job.status === 'DONE') return job;
        if (job.status === 'FAILED') throw new Error(`estúdio: ${job.error ?? 'falhou'}`);
      }
    } finally {
      // Paused or cancelled: the render must not go on alone. Harmless on a finished job.
      if (signal.aborted) await this.call('DELETE', `/jobs/${id}`, null).catch(() => undefined);
    }
  }
}
