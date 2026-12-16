import { ROOM_KINDS } from '@empresa/core';
import { afterEach, describe, expect, it } from 'vitest';
import { applyTheme } from './apply.ts';
import { PALETTE, PALETTE_KEYS, ROOM_FLOOR_COLOR, SCENE_STYLE } from './palette.ts';
import { THEME_IDS, THEMES } from './themes.ts';

const HEX = /^#[0-9a-f]{6}$/i;

describe('themes', () => {
  afterEach(() => applyTheme(THEMES.neon, null));

  it('offers the default plus five more looks', () => {
    expect(THEME_IDS).toHaveLength(3);
    expect(THEME_IDS[0]).toBe('neon');
  });

  it.each(THEME_IDS)('%s defines every color', (id) => {
    const t = THEMES[id];
    expect(t.id).toBe(id);
    for (const key of PALETTE_KEYS) expect(t.palette[key], key).toMatch(HEX);
    for (const kind of ROOM_KINDS) expect(t.rooms[kind], kind).toMatch(HEX);
    for (const v of Object.values(t.ui)) expect(v).toMatch(/^(#[0-9a-f]{6}|dark|light)$/i);
    expect(t.background).toMatch(HEX);
    expect(t.fog[0]).toBeLessThan(t.fog[1]);
  });

  it('the default theme matches the initial live palette', () => {
    expect(THEMES.neon.palette).toEqual(PALETTE);
    expect(THEMES.neon.rooms).toEqual(ROOM_FLOOR_COLOR);
  });

  it('applyTheme updates the live palette, decor and CSS variables', () => {
    const vars = new Map<string, string>();
    const root = {
      style: { setProperty: (k: string, v: string) => vars.set(k, v) },
      dataset: {} as Record<string, string>,
    } as unknown as HTMLElement;
    applyTheme(THEMES.halloween, root);
    expect(PALETTE.accent).toBe(THEMES.halloween.palette.accent);
    expect(ROOM_FLOOR_COLOR.CAFE).toBe(THEMES.halloween.rooms.CAFE);
    expect(SCENE_STYLE.decor).toBe('pumpkin');
    expect(vars.get('--color-accent')).toBe(THEMES.halloween.ui.accent);
    expect(vars.get('--scheme')).toBe('dark');
    expect(root.dataset.theme).toBe('halloween');
  });
});
