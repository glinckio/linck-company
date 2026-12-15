import { describe, expect, it } from 'vitest';
import { outfitExtrasFor, PANTS_COLORS, SHOE_COLORS } from './appearance.ts';

describe('outfitExtrasFor', () => {
  it('is deterministic per id', () => {
    expect(outfitExtrasFor('emp_1')).toEqual(outfitExtrasFor('emp_1'));
  });

  it('uses the palettes and a phase in [0, 1)', () => {
    for (let i = 0; i < 50; i++) {
      const o = outfitExtrasFor(`emp_${i}`);
      expect(PANTS_COLORS).toContain(o.pants);
      expect(SHOE_COLORS).toContain(o.shoes);
      expect(o.phase).toBeGreaterThanOrEqual(0);
      expect(o.phase).toBeLessThan(1);
    }
  });

  it('varies across employees', () => {
    const pants = new Set(Array.from({ length: 30 }, (_, i) => outfitExtrasFor(`emp_${i}`).pants));
    expect(pants.size).toBeGreaterThan(3);
  });
});
