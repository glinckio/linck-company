/** Motion as data: a value holds until the next move starts. Pure (no React), unit-tested. */
export type Ease = (t: number) => number;

export const ease = {
  out: (t: number) => 1 - (1 - t) ** 4,
  in: (t: number) => t ** 3,
  inOut: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  /** Goes a little past the target and settles. */
  over: (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2,
  /** Falls and bounces once. */
  drop: (t: number) => {
    if (t < 0.6) return (t / 0.6) ** 2;
    const u = (t - 0.6) / 0.4;
    return 1 - 0.12 * 4 * u * (1 - u);
  },
  linear: (t: number) => t,
} satisfies Record<string, Ease>;

export interface Move {
  at: number;
  to: number;
  dur?: number;
  ease?: Ease;
}

/** Value at `frame`. A move that starts before the previous one ended continues from there. */
export function follow(frame: number, initial: number, moves: readonly Move[]): number {
  let last = -1;
  moves.forEach((m, i) => {
    if (frame >= m.at) last = i;
  });
  const move = moves[last];
  if (!move) return initial;
  const from = follow(move.at, initial, moves.slice(0, last));
  const dur = move.dur ?? 14;
  const t = dur <= 0 ? 1 : Math.min(1, (frame - move.at) / dur);
  return from + (move.to - from) * (move.ease ?? ease.out)(t);
}

/** 0 → 1 starting at `at`. */
export const enter = (frame: number, at: number, dur = 12, e: Ease = ease.out) =>
  follow(frame, 0, [{ at, to: 1, dur, ease: e }]);

/** 1 between `from` and `to`, with soft edges. */
export const during = (frame: number, from: number, to: number, fade = 8) =>
  follow(frame, 0, [
    { at: from, to: 1, dur: fade },
    { at: to - fade, to: 0, dur: fade, ease: ease.linear },
  ]);

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Mixes two #rrggbb colors. */
export function mixColor(a: string, b: string, t: number): string {
  const k = Math.max(0, Math.min(1, t));
  const ch = (c: string, i: number) => Number.parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  const hex = [0, 1, 2].map((i) =>
    Math.round(mix(ch(a, i), ch(b, i), k))
      .toString(16)
      .padStart(2, '0'),
  );
  return `#${hex.join('')}`;
}
