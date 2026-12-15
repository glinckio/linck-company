/**
 * Deterministic id generation. Counters live inside the serializable simulation state,
 * so a restored snapshot continues producing the same ids as the original run.
 */
export type Sequences = Record<string, number>;

export function nextId(sequences: Sequences, prefix: string): string {
  const next = (sequences[prefix] ?? 0) + 1;
  sequences[prefix] = next;
  return `${prefix}_${next}`;
}
