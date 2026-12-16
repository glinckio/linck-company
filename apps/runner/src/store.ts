import { appendFile, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AgentEvent, Run, StoredEvent } from './types.ts';

type Listener = (event: StoredEvent) => void;

/**
 * Runs and their activity on disk (`<dataDir>/runs`): one JSON per run, written atomically,
 * plus an append-only `.events.jsonl`. Everything is also kept in memory for the API.
 */
export class RunStore {
  private readonly dir: string;
  private readonly runs = new Map<string, Run>();
  private readonly events = new Map<string, StoredEvent[]>();
  private readonly listeners = new Map<string, Set<Listener>>();
  /** Serializes writes per run so the JSON on disk is never older than a later write. */
  private readonly writes = new Map<string, Promise<void>>();

  constructor(dataDir: string) {
    this.dir = join(dataDir, 'runs');
  }

  /** Loads what is on disk. Runs left unfinished by a crash/restart are returned for repair. */
  async load(): Promise<Run[]> {
    await mkdir(this.dir, { recursive: true });
    const files = (await readdir(this.dir)).filter((f) => f.endsWith('.json'));
    for (const file of files) {
      try {
        const run = JSON.parse(await readFile(join(this.dir, file), 'utf8')) as Run;
        this.runs.set(run.id, run);
        this.events.set(run.id, await this.readEvents(run.id));
      } catch {
        // A corrupt file must not take the runner down; it is simply skipped.
      }
    }
    return [...this.runs.values()];
  }

  private async readEvents(id: string): Promise<StoredEvent[]> {
    try {
      const raw = await readFile(join(this.dir, `${id}.events.jsonl`), 'utf8');
      return raw
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as StoredEvent);
    } catch {
      return [];
    }
  }

  list(): Run[] {
    return [...this.runs.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  get(id: string): Run | undefined {
    return this.runs.get(id);
  }

  eventsOf(id: string, afterSeq = 0): StoredEvent[] {
    return (this.events.get(id) ?? []).filter((e) => e.seq > afterSeq);
  }

  async save(run: Run): Promise<void> {
    this.runs.set(run.id, run);
    if (!this.events.has(run.id)) this.events.set(run.id, []);
    const snapshot = JSON.stringify(run, null, 2);
    const previous = this.writes.get(run.id) ?? Promise.resolve();
    const next = previous.then(async () => {
      const file = join(this.dir, `${run.id}.json`);
      await writeFile(`${file}.tmp`, snapshot);
      await rename(`${file}.tmp`, file);
    });
    this.writes.set(
      run.id,
      next.catch(() => undefined),
    );
    await next;
  }

  async append(id: string, event: AgentEvent): Promise<StoredEvent> {
    const list = this.events.get(id) ?? [];
    this.events.set(id, list);
    const stored: StoredEvent = {
      seq: (list.at(-1)?.seq ?? 0) + 1,
      at: new Date().toISOString(),
      event,
    };
    list.push(stored);
    for (const l of this.listeners.get(id) ?? []) l(stored);
    await appendFile(join(this.dir, `${id}.events.jsonl`), `${JSON.stringify(stored)}\n`);
    return stored;
  }

  subscribe(id: string, listener: Listener): () => void {
    const set = this.listeners.get(id) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(id, set);
    return () => set.delete(listener);
  }
}
