import { JsonStore } from '../json-store.ts';
import { cosine, type Embedder } from './embeddings.ts';

/**
 * Each project's growing knowledge (ADR-0022): what the team delivered (requirements,
 * architecture, design, review, PR), what the project manager studied in the code and the
 * answers he already gave. Stored per repository as text chunks with a Voyage embedding;
 * retrieval is cosine similarity (or plain word overlap when Voyage is not configured or a
 * chunk has no vector yet). Small JSON files: fine for a few thousand chunks per project.
 */
export interface KnowledgeChunk {
  id: string;
  /** Where it came from: `flow:<id>`, `study:<runId>`, `qa:<runId>`. Re-adding a source replaces it. */
  source: string;
  title: string;
  text: string;
  at: string;
  vector: number[] | null;
}

export interface RepoKnowledge {
  /** `owner__name`. */
  id: string;
  repository: string;
  chunks: KnowledgeChunk[];
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeHit {
  repository: string;
  source: string;
  title: string;
  text: string;
  at: string;
  score: number;
}

const MAX_CHUNK = 1600;
const MAX_CHUNKS_PER_REPO = 4000;

const repoId = (repository: string) => repository.replace('/', '__');

function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
}

/** Splits a Markdown document by its headings, then by size. */
export function chunkDocument(title: string, doc: string): Array<{ title: string; text: string }> {
  const out: Array<{ title: string; text: string }> = [];
  let heading = title;
  let buf: string[] = [];
  const flush = () => {
    const text = buf.join('\n').trim();
    buf = [];
    if (!text) return;
    for (let i = 0; i < text.length; i += MAX_CHUNK) {
      out.push({ title: heading, text: text.slice(i, i + MAX_CHUNK) });
    }
  };
  for (const line of doc.split('\n')) {
    const h = /^#{1,3}\s+(.+)$/.exec(line);
    if (h) {
      flush();
      heading = `${title} · ${h[1]?.trim()}`;
    } else buf.push(line);
  }
  flush();
  return out;
}

export class KnowledgeBase {
  private readonly store: JsonStore<RepoKnowledge>;
  private readonly embedder: Embedder;
  private queue: Promise<unknown> = Promise.resolve();
  private seq = 0;

  constructor(dataDir: string, embedder: Embedder) {
    this.store = new JsonStore<RepoKnowledge>(dataDir, 'knowledge');
    this.embedder = embedder;
  }

  get semantic(): boolean {
    return this.embedder.configured;
  }

  async load(): Promise<void> {
    await this.store.load();
  }

  /** Adds (or replaces) one source's document for a repository. Returns the chunk count. */
  add(repository: string, source: string, title: string, doc: string): Promise<number> {
    const next = this.queue.then(async () => {
      const parts = chunkDocument(title, doc);
      let vectors: Array<number[] | null> = parts.map(() => null);
      if (this.embedder.configured && parts.length > 0) {
        try {
          vectors = await this.embedder.embed(
            parts.map((p) => `${p.title}\n${p.text}`),
            'document',
          );
        } catch {
          // Kept without vectors: text search still finds them.
        }
      }
      const now = new Date().toISOString();
      const id = repoId(repository);
      const base = this.store.get(id) ?? {
        id,
        repository,
        chunks: [],
        createdAt: now,
        updatedAt: now,
      };
      const fresh = parts.map((p, i) => ({
        id: `k_${Date.now().toString(36)}_${++this.seq}`,
        source,
        title: p.title,
        text: p.text,
        at: now,
        // 5 decimals are plenty for cosine and keep the JSON small.
        vector: vectors[i]?.map((x) => Math.round(x * 1e5) / 1e5) ?? null,
      }));
      const chunks = [...base.chunks.filter((c) => c.source !== source), ...fresh].slice(
        -MAX_CHUNKS_PER_REPO,
      );
      await this.store.save({ ...base, chunks, updatedAt: now });
      return fresh.length;
    });
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** What the base knows about a repository (for the project manager's context). */
  stats(repository: string): { chunks: number; updatedAt: string | null; studied: boolean } {
    const k = this.store.get(repoId(repository));
    return {
      chunks: k?.chunks.length ?? 0,
      updatedAt: k?.updatedAt ?? null,
      studied: k?.chunks.some((c) => c.source.startsWith('study:')) ?? false,
    };
  }

  /** Every repository the base knows, most recently updated first. */
  overview(): Array<{ repository: string; chunks: number; studied: boolean; updatedAt: string }> {
    return this.store
      .list()
      .map((k) => ({
        repository: k.repository,
        chunks: k.chunks.length,
        studied: k.chunks.some((c) => c.source.startsWith('study:')),
        updatedAt: k.updatedAt,
      }))
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }

  /** The `k` chunks closest to `query`, in the given repositories (all when null). */
  async search(repositories: string[] | null, query: string, k = 6): Promise<KnowledgeHit[]> {
    await this.queue;
    const pool = this.store
      .list()
      .filter((r) => repositories === null || repositories.includes(r.repository))
      .flatMap((r) => r.chunks.map((c) => ({ repository: r.repository, c })));
    if (pool.length === 0 || !query.trim()) return [];
    let qv: number[] | null = null;
    if (this.embedder.configured && pool.some((p) => p.c.vector)) {
      try {
        [qv] = (await this.embedder.embed([query], 'query')) as [number[]];
      } catch {
        qv = null;
      }
    }
    const qWords = new Set(words(query));
    const lexical = (text: string) => {
      if (qWords.size === 0) return 0;
      const w = new Set(words(text));
      let hit = 0;
      for (const q of qWords) if (w.has(q)) hit += 1;
      return hit / qWords.size;
    };
    return pool
      .map(({ repository, c }) => ({
        repository,
        source: c.source,
        title: c.title,
        text: c.text,
        at: c.at,
        score: qv && c.vector ? cosine(qv, c.vector) : lexical(`${c.title} ${c.text}`) * 0.5,
      }))
      .filter((h) => h.score > 0.05)
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
  }
}
