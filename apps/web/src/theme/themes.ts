import type { RoomKind } from '@empresa/core';
import type { Palette } from './palette.ts';

/**
 * Visual themes of the company (director's request, 2026-12-15). A theme only changes how
 * things look — never the layout or the simulation. Original styles: they evoke a mood
 * (Halloween, sci-fi…) without copying any game or franchise.
 */
export const THEME_IDS = ['neon', 'halloween', 'futurista'] as const;
export type ThemeId = (typeof THEME_IDS)[number];

/** What stands where the layout has a PLANT. */
export type Decor = 'plant' | 'pumpkin' | 'holo';

export interface UiTokens {
  night: string;
  paper: string;
  paper2: string;
  ink: string;
  inkSoft: string;
  accent: string;
  accent2: string;
  line: string;
  scheme: 'dark' | 'light';
}

export interface SceneLights {
  sky: string;
  ground: string;
  hemi: number;
  sun: string;
  sunIntensity: number;
  rim: string;
  rimIntensity: number;
  ambient: number;
}

export interface Theme {
  id: ThemeId;
  name: string;
  description: string;
  /** Three swatches for the picker. */
  swatches: [string, string, string];
  ui: UiTokens;
  palette: Palette;
  rooms: Record<RoomKind, string>;
  background: string;
  fog: [near: number, far: number];
  lights: SceneLights;
  decor: Decor;
}

const NEON: Theme = {
  id: 'neon',
  name: 'Neon (padrão)',
  description: 'Escuro tecnológico, ciano e violeta.',
  swatches: ['#0b1020', '#22d3ee', '#8b5cf6'],
  ui: {
    night: '#0b1020',
    paper: '#111a2e',
    paper2: '#1a2540',
    ink: '#e6edf7',
    inkSoft: '#8b9bb4',
    accent: '#22d3ee',
    accent2: '#8b5cf6',
    line: '#26324d',
    scheme: 'dark',
  },
  palette: {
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
  },
  rooms: {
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
  },
  background: '#0b1020',
  fog: [120, 260],
  lights: {
    sky: '#eef4ff',
    ground: '#3a4766',
    hemi: 1.6,
    sun: '#f4f8ff',
    sunIntensity: 2.4,
    rim: '#dbe6ff',
    rimIntensity: 0.45,
    ambient: 0.15,
  },
  decor: 'plant',
};

const HALLOWEEN: Theme = {
  id: 'halloween',
  name: 'Halloween',
  description: 'Noite roxa, abóboras e luz de vela.',
  swatches: ['#140b1f', '#f97316', '#a3e635'],
  ui: {
    night: '#0f0818',
    paper: '#1a1026',
    paper2: '#271936',
    ink: '#f5e9dc',
    inkSoft: '#b39cc4',
    accent: '#f97316',
    accent2: '#a3e635',
    line: '#3a2850',
    scheme: 'dark',
  },
  palette: {
    wood: '#7a604a',
    woodDark: '#33261d',
    ink: '#120a18',
    charcoal: '#241830',
    metal: '#6e6478',
    paper: '#e9dcc5',
    fabric: '#4c1d5e',
    violet: '#9333ea',
    cyan: '#a3e635',
    plant: '#f97316',
    plantLight: '#fb923c',
    pot: '#3b2a1e',
    screen: '#0d0712',
    screenGlow: '#f97316',
    wall: '#5a4870',
    wallCap: '#1c1226',
    wallExterior: '#2a1f36',
    ground: '#0b0612',
    slab: '#1e1428',
    accent: '#f97316',
  },
  rooms: {
    RECEPTION: '#6b5585',
    DEVELOPMENT: '#62507e',
    MEETING: '#72557a',
    INTERVIEW: '#655574',
    BOARD: '#7a4c6a',
    CAFE: '#566a50',
    PRODUCT_DESIGN: '#6c5078',
    FINANCE: '#5d6b45',
    NEWSROOM: '#7a4a58',
    STUDIO: '#5a4a78',
    REVIEW: '#4a5f6b',
    SCREENING: '#453a5c',
    CORRIDOR: '#54456a',
  },
  background: '#0f0818',
  fog: [70, 190],
  lights: {
    sky: '#c4a6ff',
    ground: '#2a1200',
    hemi: 1.6,
    sun: '#ffb66b',
    sunIntensity: 2.3,
    rim: '#a3e635',
    rimIntensity: 0.6,
    ambient: 0.12,
  },
  decor: 'pumpkin',
};

const FUTURISTA: Theme = {
  id: 'futurista',
  name: 'Futurista',
  description: 'Laboratório branco, cromado e hologramas azuis.',
  swatches: ['#eef3f9', '#2563eb', '#06b6d4'],
  ui: {
    night: '#e6edf6',
    paper: '#f8fbff',
    paper2: '#e8eef7',
    ink: '#0f1b2d',
    inkSoft: '#5b6b82',
    accent: '#2563eb',
    accent2: '#06b6d4',
    line: '#cfd9e6',
    scheme: 'light',
  },
  palette: {
    wood: '#f4f7fb',
    woodDark: '#aeb9c8',
    ink: '#1e293b',
    charcoal: '#94a3b8',
    metal: '#cbd5e1',
    paper: '#ffffff',
    fabric: '#e2e8f0',
    violet: '#6366f1',
    cyan: '#06b6d4',
    plant: '#38bdf8',
    plantLight: '#7dd3fc',
    pot: '#e2e8f0',
    screen: '#0b1a33',
    screenGlow: '#60a5fa',
    wall: '#ffffff',
    wallCap: '#93c5fd',
    wallExterior: '#e2e8f0',
    ground: '#dbe4ef',
    slab: '#c3cfdd',
    accent: '#2563eb',
  },
  rooms: {
    RECEPTION: '#f1f5fa',
    DEVELOPMENT: '#eaf1f9',
    MEETING: '#eef0fb',
    INTERVIEW: '#f2f4f8',
    BOARD: '#ecebfa',
    CAFE: '#e9f6f6',
    PRODUCT_DESIGN: '#f0edfa',
    FINANCE: '#eaf7ef',
    NEWSROOM: '#fbe9ef',
    STUDIO: '#ece9fb',
    REVIEW: '#e6f3f8',
    SCREENING: '#dfdcea',
    CORRIDOR: '#f7f9fc',
  },
  background: '#e6edf6',
  fog: [140, 300],
  lights: {
    sky: '#ffffff',
    ground: '#b8c7da',
    hemi: 1.9,
    sun: '#ffffff',
    sunIntensity: 2.2,
    rim: '#bfdbfe',
    rimIntensity: 0.6,
    ambient: 0.25,
  },
  decor: 'holo',
};

export const THEMES: Readonly<Record<ThemeId, Theme>> = {
  neon: NEON,
  halloween: HALLOWEEN,
  futurista: FUTURISTA,
};

export function isThemeId(v: unknown): v is ThemeId {
  return typeof v === 'string' && (THEME_IDS as readonly string[]).includes(v);
}
