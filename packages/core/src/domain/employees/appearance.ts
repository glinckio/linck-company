/**
 * Basic visual customization (Phase 2). Pure data: the engine never renders it; the
 * renderer maps each value to a model, texture or color. Outfit color comes from the
 * department, so it is not stored here.
 */
export const BODY_TYPES = ['BODY_A', 'BODY_B'] as const;
export type BodyType = (typeof BODY_TYPES)[number];

export const SKIN_TONE_COUNT = 4;

export const HAIR_STYLES = [
  'SHORT',
  'BUZZED',
  'BUZZED_SOFT',
  'LONG',
  'BUNS',
  'SHORT_BEARD',
  'BUZZED_BEARD',
] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

export const HAIR_COLORS = [
  '#2a211c',
  '#4a3223',
  '#7b5434',
  '#b88a4a',
  '#d9c08a',
  '#8c8c8c',
  '#a2412b',
] as const;

export interface EmployeeAppearance {
  body: BodyType;
  /** 0 (lightest) … SKIN_TONE_COUNT − 1 (darkest). */
  skinTone: number;
  hairStyle: HairStyle;
  /** `#rrggbb`. */
  hairColor: string;
}

const HEX = /^#[0-9a-f]{6}$/i;

export function isValidAppearance(a: unknown): a is EmployeeAppearance {
  if (typeof a !== 'object' || a === null) return false;
  const v = a as Record<string, unknown>;
  return (
    BODY_TYPES.includes(v.body as BodyType) &&
    Number.isInteger(v.skinTone) &&
    (v.skinTone as number) >= 0 &&
    (v.skinTone as number) < SKIN_TONE_COUNT &&
    HAIR_STYLES.includes(v.hairStyle as HairStyle) &&
    typeof v.hairColor === 'string' &&
    HEX.test(v.hairColor)
  );
}

/** Deterministic default from a random source (used when a command gives none). */
export function randomAppearance(random: {
  int(maxExclusive: number): number;
}): EmployeeAppearance {
  return {
    body: BODY_TYPES[random.int(BODY_TYPES.length)] as BodyType,
    skinTone: random.int(SKIN_TONE_COUNT),
    hairStyle: HAIR_STYLES[random.int(HAIR_STYLES.length)] as HairStyle,
    hairColor: HAIR_COLORS[random.int(HAIR_COLORS.length)] as string,
  };
}
