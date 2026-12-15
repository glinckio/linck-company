/**
 * Render-only outfit variation derived from the employee id. Business-relevant looks
 * (body, skin, hair) live in core (`Employee.appearance`); the shirt uses the department
 * color. Trousers and shoes just add variety and carry no meaning.
 */
export const PANTS_COLORS = [
  '#2f3a4a',
  '#3b3632',
  '#4d5a46',
  '#5a4a3a',
  '#2b2b2b',
  '#6b6258',
] as const;
export const SHOE_COLORS = ['#1f1b18', '#4a3426', '#e8e2d6', '#2b2f36'] as const;

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface OutfitExtras {
  pants: string;
  shoes: string;
  /** 0..1, used to desynchronize idle animations between characters. */
  phase: number;
}

export function outfitExtrasFor(id: string): OutfitExtras {
  const h = hash(id);
  return {
    pants: PANTS_COLORS[h % PANTS_COLORS.length] as string,
    shoes: SHOE_COLORS[(h >>> 5) % SHOE_COLORS.length] as string,
    phase: ((h >>> 9) % 1000) / 1000,
  };
}
