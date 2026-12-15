import { describe, expect, it } from 'vitest';
import { appearanceFor, HAIR_STYLES, SKIN_TONES } from './appearance.ts';

describe('appearanceFor', () => {
  it('is deterministic per id', () => {
    expect(appearanceFor('emp_1')).toEqual(appearanceFor('emp_1'));
  });

  it('produces values from the palettes and a sane height', () => {
    for (let i = 0; i < 50; i++) {
      const a = appearanceFor(`emp_${i}`);
      expect(SKIN_TONES).toContain(a.skin);
      expect(HAIR_STYLES).toContain(a.hairStyle);
      expect(a.scale).toBeGreaterThanOrEqual(0.94);
      expect(a.scale).toBeLessThanOrEqual(1.06);
    }
  });

  it('varies across employees', () => {
    const skins = new Set(Array.from({ length: 30 }, (_, i) => appearanceFor(`emp_${i}`).skin));
    expect(skins.size).toBeGreaterThan(3);
  });
});
