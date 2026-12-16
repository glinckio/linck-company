import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Flow } from './types.ts';

/** Flows on disk (`<dataDir>/flows`), one JSON each, written atomically and in order. */
export class FlowStore {
  private readonly dir: string;
  private readonly flows = new Map<string, Flow>();
  private readonly writes = new Map<string, Promise<void>>();

  constructor(dataDir: string) {
    this.dir = join(dataDir, 'flows');
  }

  async load(): Promise<Flow[]> {
    await mkdir(this.dir, { recursive: true });
    for (const file of (await readdir(this.dir)).filter((f) => f.endsWith('.json'))) {
      try {
        const flow = JSON.parse(await readFile(join(this.dir, file), 'utf8')) as Flow;
        this.flows.set(flow.id, flow);
      } catch {
        // skip a corrupt file
      }
    }
    return this.list();
  }

  list(): Flow[] {
    return [...this.flows.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  get(id: string): Flow | undefined {
    return this.flows.get(id);
  }

  async save(flow: Flow): Promise<void> {
    flow.updatedAt = new Date().toISOString();
    this.flows.set(flow.id, flow);
    const snapshot = JSON.stringify(flow, null, 2);
    const previous = this.writes.get(flow.id) ?? Promise.resolve();
    const next = previous.then(async () => {
      const file = join(this.dir, `${flow.id}.json`);
      await writeFile(`${file}.tmp`, snapshot);
      await rename(`${file}.tmp`, file);
    });
    this.writes.set(
      flow.id,
      next.catch(() => undefined),
    );
    await next;
  }
}
