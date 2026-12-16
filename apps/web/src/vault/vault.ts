import type { FloorId } from '@empresa/core';

/**
 * Per-floor credential vault (ADR-0011). Every floor keeps its secrets under its own key
 * prefix, and code only ever gets the vault of one floor: whatever works for floor 1 (the
 * receptionist, future freelance agents) never receives a handle to floor 2's tokens, and
 * vice versa.
 *
 * This is logical isolation inside one browser profile, not encryption: anyone with access
 * to this machine's browser can read localStorage. Tokens stored here must be read-only and
 * short-lived where the provider allows it.
 */
export interface FloorVault {
  readonly floorId: FloorId;
  get<T>(key: string): T | null;
  set(key: string, value: unknown): void;
  remove(key: string): void;
}

const PREFIX = 'empresa-virtual/vault';

export function vaultKey(floorId: FloorId, key: string): string {
  return `${PREFIX}/${floorId}/${key}`;
}

export function floorVault(
  floorId: FloorId,
  storage: Storage | null = defaultStorage(),
): FloorVault {
  return {
    floorId,
    get<T>(key: string): T | null {
      try {
        const raw = storage?.getItem(vaultKey(floorId, key));
        return raw ? (JSON.parse(raw) as T) : null;
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        storage?.setItem(vaultKey(floorId, key), JSON.stringify(value));
      } catch {
        // storage full/unavailable: the connection just won't be remembered
      }
    },
    remove(key) {
      try {
        storage?.removeItem(vaultKey(floorId, key));
      } catch {
        // ignore
      }
    },
  };
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
