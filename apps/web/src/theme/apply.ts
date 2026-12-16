import { PALETTE, ROOM_FLOOR_COLOR, SCENE_STYLE } from './palette.ts';
import type { Theme, UiTokens } from './themes.ts';

const CSS_VARS: Record<Exclude<keyof UiTokens, 'scheme'>, string> = {
  night: '--color-night',
  paper: '--color-paper',
  paper2: '--color-paper-2',
  ink: '--color-ink',
  inkSoft: '--color-ink-soft',
  accent: '--color-accent',
  accent2: '--color-accent-2',
  line: '--color-line',
};

/**
 * Makes `theme` the live look: copies its colors into the scene palette (read on the next
 * scene mount) and overrides the Tailwind color variables on <html> for the panels.
 */
export function applyTheme(theme: Theme, root: HTMLElement | null = documentRoot()): void {
  Object.assign(PALETTE, theme.palette);
  Object.assign(ROOM_FLOOR_COLOR, theme.rooms);
  SCENE_STYLE.decor = theme.decor;
  if (!root) return;
  for (const [key, cssVar] of Object.entries(CSS_VARS) as [keyof typeof CSS_VARS, string][]) {
    root.style.setProperty(cssVar, theme.ui[key]);
  }
  root.style.setProperty('--scheme', theme.ui.scheme);
  root.dataset.theme = theme.id;
}

function documentRoot(): HTMLElement | null {
  return typeof document === 'undefined' ? null : document.documentElement;
}
