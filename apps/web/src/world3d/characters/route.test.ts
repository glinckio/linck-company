import { describe, expect, it } from 'vitest';
import { advanceRoute, newRoute } from './route.ts';

describe('render-side route (real time)', () => {
  it('follows the corners instead of cutting across', () => {
    const r = newRoute({ x: 0, z: 0 }, [
      { x: 2, z: 0 },
      { x: 2, z: 2 },
    ]);
    expect(advanceRoute(r, 1)).toEqual({ x: 1, z: 0 });
    expect(advanceRoute(r, 2)).toEqual({ x: 2, z: 1 });
    expect(r.done).toBe(false);
    expect(advanceRoute(r, 5)).toEqual({ x: 2, z: 2 });
    expect(r.done).toBe(true);
    expect(advanceRoute(r, 1)).toEqual({ x: 2, z: 2 });
  });

  it('a route with nowhere to go is already done', () => {
    expect(newRoute({ x: 1, z: 1 }, []).done).toBe(true);
  });
});
