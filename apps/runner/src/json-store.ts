import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

interface Stored {
  id: string;
  createdAt: string;
  updatedAt: string;
}

/** Records on disk (`<dataDir>/<folder>`), one JSON each, written atomically and in order. */
export class JsonStore<T extends Stored> {
  private readonly dir: string;
  private readonly items = new Map<string, T>();
  private readonly writes = new Map<string, Promise<void>>();
  /** Deleted ids: a late save (a job finishing after the delete) must not bring them back. */
  private readonly removed = new Set<string>();

  constructor(dataDir: string, folder: string) {
    this.dir = join(dataDir, folder);
  }

  async load(): Promise<T[]> {
    await mkdir(this.dir, { recursive: true });
    for (const file of (await readdir(this.dir)).filter((f) => f.endsWith('.json'))) {
      try {
        const item = JSON.parse(await readFile(join(this.dir, file), 'utf8')) as T;
        this.items.set(item.id, item);
      } catch {
        // skip a corrupt file
      }
    }
    return this.list();
  }

  /** Newest first. */
  list(): T[] {
    return [...this.items.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  get(id: string): T | undefined {
    return this.items.get(id);
  }

  async save(item: T): Promise<void> {
    if (this.removed.has(item.id)) return;
    item.updatedAt = new Date().toISOString();
    this.items.set(item.id, item);
    const snapshot = JSON.stringify(item, null, 2);
    const previous = this.writes.get(item.id) ?? Promise.resolve();
    const next = previous.then(async () => {
      const file = join(this.dir, `${item.id}.json`);
      await writeFile(`${file}.tmp`, snapshot);
      await rename(`${file}.tmp`, file);
    });
    this.writes.set(
      item.id,
      next.catch(() => undefined),
    );
    await next;
  }

  /** Deletes the record and its file, after any write still in flight. */
  async remove(id: string): Promise<void> {
    this.removed.add(id);
    this.items.delete(id);
    await (this.writes.get(id) ?? Promise.resolve());
    this.writes.delete(id);
    const file = join(this.dir, `${id}.json`);
    await rm(file, { force: true });
    await rm(`${file}.tmp`, { force: true });
  }
}
