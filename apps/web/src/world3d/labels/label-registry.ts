import type { Vector3 } from 'three';

/**
 * Screen-space labels without nested React roots (drei <Html> unmounts its own root during
 * render, which React 19 StrictMode reports as an error).
 * DOM labels live outside the Canvas and register here; <LabelProjector> moves them each frame
 * by mutating style.transform — no React state per frame (ADR-0004).
 */
export interface LabelEntry {
  el: HTMLElement;
  anchor: () => Vector3 | null;
}

export const labelRegistry = new Map<string, LabelEntry>();
