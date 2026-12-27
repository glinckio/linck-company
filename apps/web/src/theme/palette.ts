import type { RoomKind } from '@empresa/core';
import type { Decor } from './themes.ts';

/**
 * Live colors of the 3D office. Mutable on purpose: `applyTheme` copies the active theme
 * into these objects and the scene remounts (keyed by theme id), so every piece reads the
 * new colors without threading a theme through each component. No three.js here, so the
 * panels can switch themes without pulling the renderer into their chunk.
 */
export const PALETTE_KEYS = [
  'wood',
  'woodDark',
  'ink',
  'charcoal',
  'metal',
  'paper',
  'fabric',
  'violet',
  'cyan',
  'plant',
  'plantLight',
  'pot',
  'screen',
  'screenGlow',
  'wall',
  'wallCap',
  'wallExterior',
  'ground',
  'slab',
  /** Selection / highlight glow. */
  'accent',
] as const;
export type PaletteKey = (typeof PALETTE_KEYS)[number];
export type Palette = Record<PaletteKey, string>;

export const PALETTE: Palette = {
  wood: '#c9d1dc',
  woodDark: '#6f7d94',
  ink: '#1b2234',
  charcoal: '#2c3850',
  metal: '#9aa6b8',
  paper: '#eef2f7',
  fabric: '#34446a',
  violet: '#8b5cf6',
  cyan: '#22d3ee',
  plant: '#3f8f6e',
  plantLight: '#5fb98d',
  pot: '#c3ccd9',
  screen: '#0e1628',
  screenGlow: '#38bdf8',
  wall: '#e6ebf2',
  wallCap: '#4b5b78',
  wallExterior: '#cdd6e3',
  ground: '#141c30',
  slab: '#26314b',
  accent: '#22d3ee',
};

/** Scene extras of the active theme that are not plain colors. */
export const SCENE_STYLE: { decor: Decor } = { decor: 'plant' };

export const ROOM_FLOOR_COLOR: Record<RoomKind, string> = {
  RECEPTION: '#d5deeb',
  DEVELOPMENT: '#c9d6e8',
  MEETING: '#d4d0ec',
  INTERVIEW: '#d9dde9',
  BOARD: '#cdc8e6',
  CAFE: '#cfe4e0',
  PRODUCT_DESIGN: '#d8d2ec',
  FINANCE: '#cfe6d6',
  NEWSROOM: '#ecd3dc',
  STUDIO: '#d6d0ec',
  REVIEW: '#d0e2ea',
  SCREENING: '#cbc6da',
  CORRIDOR: '#e2e7ef',
};
