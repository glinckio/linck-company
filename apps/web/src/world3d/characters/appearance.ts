/**
 * Visual-only variation derived deterministically from the employee id (no business meaning).
 * Phase 4/6 may replace this with explicit customization stored on the employee.
 */
export const SKIN_TONES = [
  '#f1d3b3',
  '#e0b48f',
  '#c68e63',
  '#a06a43',
  '#7a4b2e',
  '#5a3621',
] as const;
export const HAIR_COLORS = [
  '#2a211c',
  '#4a3223',
  '#7b5434',
  '#b88a4a',
  '#d9c08a',
  '#8c8c8c',
  '#a2412b',
] as const;
export const HAIR_STYLES = ['short', 'long', 'bun', 'buzz'] as const;
export const PANTS_COLORS = ['#2f3a4a', '#3b3632', '#4d5a46', '#5a4a3a', '#2b2b2b'] as const;

export interface Appearance {
  skin: string;
  hair: string;
  hairStyle: (typeof HAIR_STYLES)[number];
  pants: string;
  /** Height multiplier around 1.0. */
  scale: number;
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pick<T>(list: readonly T[], n: number): T {
  return list[n % list.length] as T;
}

export function appearanceFor(id: string): Appearance {
  const h = hash(id);
  return {
    skin: pick(SKIN_TONES, h),
    hair: pick(HAIR_COLORS, h >>> 3),
    hairStyle: pick(HAIR_STYLES, h >>> 7),
    pants: pick(PANTS_COLORS, h >>> 11),
    scale: 0.94 + ((h >>> 15) % 13) / 100,
  };
}
