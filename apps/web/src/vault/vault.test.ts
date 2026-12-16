import { describe, expect, it } from 'vitest';
import { floorVault, vaultKey } from './vault.ts';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

describe('floor vaults (ADR-0011)', () => {
  it('keeps each floor under its own key prefix', () => {
    const storage = memoryStorage();
    const personal = floorVault('floor.1', storage);
    const work = floorVault('floor.2', storage);
    personal.set('github.token', 'personal-token');
    work.set('github.token', 'work-token');
    expect(personal.get('github.token')).toBe('personal-token');
    expect(work.get('github.token')).toBe('work-token');
    expect(storage.getItem(vaultKey('floor.1', 'github.token'))).toBe('"personal-token"');
    expect(vaultKey('floor.2', 'x')).toBe('empresa-virtual/vault/floor.2/x');
  });

  it('removing from one floor never touches the other', () => {
    const storage = memoryStorage();
    floorVault('floor.1', storage).set('k', 1);
    floorVault('floor.2', storage).set('k', 2);
    floorVault('floor.2', storage).remove('k');
    expect(floorVault('floor.1', storage).get('k')).toBe(1);
    expect(floorVault('floor.2', storage).get('k')).toBeNull();
  });

  it('survives corrupt values and missing storage', () => {
    const storage = memoryStorage();
    storage.setItem(vaultKey('floor.1', 'bad'), '{nope');
    expect(floorVault('floor.1', storage).get('bad')).toBeNull();
    const none = floorVault('floor.1', null);
    none.set('a', 1);
    expect(none.get('a')).toBeNull();
  });
});
