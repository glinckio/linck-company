/**
 * Seeded PRNG (mulberry32). Its whole state is one 32-bit integer stored in the
 * simulation state, so snapshots reproduce the exact same random sequence.
 */
export function nextRandom(state: number): [value: number, nextState: number] {
  const nextState = (state + 0x6d2b79f5) | 0;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, nextState];
}

/** Hashes a string seed into an initial 32-bit state. */
export function seedFromString(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}

/** Mutable view over a state holder, convenient inside a tick. */
export interface RandomSource {
  next(): number;
  /** Integer in [0, maxExclusive). */
  int(maxExclusive: number): number;
  chance(probability: number): boolean;
  /** Uniformly picks one element. Throws on an empty list. */
  pick<T>(items: readonly T[]): T;
}

export function createRandomSource(holder: { rngState: number }): RandomSource {
  const next = () => {
    const [value, state] = nextRandom(holder.rngState);
    holder.rngState = state;
    return value;
  };
  return {
    next,
    int: (maxExclusive) => Math.floor(next() * maxExclusive),
    chance: (probability) => next() < probability,
    pick: <T>(items: readonly T[]): T => {
      if (items.length === 0) throw new RangeError('pick() on an empty list');
      return items[Math.floor(next() * items.length)] as T;
    },
  };
}
