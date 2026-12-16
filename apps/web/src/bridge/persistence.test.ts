import { INITIAL_LAYOUT, SimulationEngine, seedDemoCompany } from '@empresa/core';
import { describe, expect, it } from 'vitest';
import {
  clearSnapshot,
  loadSnapshot,
  SAVE_KEY,
  type SaveStorage,
  saveSnapshot,
} from './persistence.ts';

function memoryStorage(): SaveStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe('persistence', () => {
  it('saves and loads a snapshot that restores the same state', () => {
    const engine = new SimulationEngine({ layout: INITIAL_LAYOUT, seed: 'save' });
    seedDemoCompany(engine);
    engine.step(90);
    const storage = memoryStorage();
    expect(saveSnapshot(storage, engine.snapshot())).toBe(true);
    const loaded = loadSnapshot(storage);
    expect(loaded).not.toBeNull();
    const restored = SimulationEngine.fromSnapshot(loaded as NonNullable<typeof loaded>, {
      layout: INITIAL_LAYOUT,
    });
    expect(restored.ok && JSON.stringify(restored.value.getState())).toBe(
      JSON.stringify(engine.getState()),
    );
  });

  it('ignores garbage and missing saves, and clears', () => {
    const storage = memoryStorage();
    expect(loadSnapshot(storage)).toBeNull();
    storage.setItem(SAVE_KEY, '{not json');
    expect(loadSnapshot(storage)).toBeNull();
    storage.setItem(SAVE_KEY, '{"kind":"other"}');
    expect(loadSnapshot(storage)).toBeNull();
    clearSnapshot(storage);
    expect(storage.data.size).toBe(0);
    expect(loadSnapshot(null)).toBeNull();
  });

  it('reports a full storage instead of throwing', () => {
    const full: SaveStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceeded');
      },
      removeItem: () => undefined,
    };
    const engine = new SimulationEngine({ layout: INITIAL_LAYOUT, seed: 'x', behaviors: [] });
    expect(saveSnapshot(full, engine.snapshot())).toBe(false);
  });
});
