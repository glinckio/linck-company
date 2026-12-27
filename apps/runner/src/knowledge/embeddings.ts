/**
 * Voyage AI embeddings (ADR-0022), straight over HTTP: no SDK, no dependency. The key stays
 * in the runner. `input_type` tells documents from queries (Voyage prepends its own prompt).
 */
export const EMBED_DIMENSION = 512;
/** Voyage accepts up to 1000 inputs per request; batches stay well under the token limit. */
const BATCH = 64;

export class EmbeddingError extends Error {
  readonly status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

export interface Embedder {
  readonly configured: boolean;
  embed(texts: string[], type: 'document' | 'query', signal?: AbortSignal): Promise<number[][]>;
}

export class VoyageEmbedder implements Embedder {
  private readonly key: string | null;
  private readonly url: string;
  private readonly model: string;

  constructor(key: string | null, url: string, model: string) {
    this.key = key;
    this.url = url;
    this.model = model;
  }

  get configured(): boolean {
    return this.key !== null;
  }

  async embed(
    texts: string[],
    type: 'document' | 'query',
    signal?: AbortSignal,
  ): Promise<number[][]> {
    if (!this.key) throw new EmbeddingError('VOYAGE_API_KEY não configurada', 503);
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH) {
      const input = texts.slice(i, i + BATCH);
      let res: Response;
      try {
        res = await fetch(`${this.url}/v1/embeddings`, {
          method: 'POST',
          headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            input,
            model: this.model,
            input_type: type,
            output_dimension: EMBED_DIMENSION,
          }),
          ...(signal ? { signal } : {}),
        });
      } catch (e) {
        throw new EmbeddingError(`Voyage inacessível: ${e instanceof Error ? e.message : e}`);
      }
      if (!res.ok) {
        const status = res.status === 401 || res.status === 403 ? 502 : res.status;
        throw new EmbeddingError(`Voyage respondeu ${res.status}`, status);
      }
      const body = (await res.json()) as { data?: Array<{ embedding: number[]; index: number }> };
      const data = [...(body.data ?? [])].sort((a, b) => a.index - b.index);
      if (data.length !== input.length) throw new EmbeddingError('resposta incompleta do Voyage');
      for (const d of data) out.push(d.embedding);
    }
    return out;
  }
}

export function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i] as number;
    const y = b[i] as number;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}
