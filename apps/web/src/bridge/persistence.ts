import type { SimSnapshot } from '@empresa/core';

/** Local persistence of the simulation: one snapshot per company in localStorage. */
export const SAVE_KEY = 'empresa-virtual/company';
/** Fictional demo company (`?demo` in development, E2E). Never overwrites the real one. */
export const DEMO_SAVE_KEY = 'empresa-virtual/demo';
/** Phase 3–4 save (fictional 14-person company) — dropped when the real company starts. */
export const LEGACY_SAVE_KEY = 'empresa-virtual/save';

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function loadSnapshot(storage: SaveStorage | null, key = SAVE_KEY): SimSnapshot | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SimSnapshot;
    return parsed?.kind === 'empresa-virtual/sim-snapshot' ? parsed : null;
  } catch {
    return null;
  }
}

/** Returns false when the storage is unavailable or full (the game keeps running). */
export function saveSnapshot(
  storage: SaveStorage | null,
  snapshot: SimSnapshot,
  key = SAVE_KEY,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function clearSnapshot(storage: SaveStorage | null, key = SAVE_KEY): void {
  try {
    storage?.removeItem(key);
  } catch {
    // ignore
  }
}

export function browserStorage(): SaveStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}
