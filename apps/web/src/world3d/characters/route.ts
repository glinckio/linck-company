/**
 * Render-side walk along a path at a real pace (ADR-0010 real time). In real time one
 * simulation step lasts a minute, so interpolating between steps would freeze walkers or
 * cut through walls; instead the scene replays the planned path on its own clock.
 */
export interface RoutePoint {
  x: number;
  z: number;
}

export interface Route {
  points: RoutePoint[];
  segment: number;
  progress: number;
  done: boolean;
}

/** Real walking pace of the avatars, meters per second. */
export const REAL_WALK_M_PER_S = 1.5;

export function newRoute(from: RoutePoint, rest: readonly RoutePoint[]): Route {
  const points = [{ x: from.x, z: from.z }, ...rest.map((p) => ({ x: p.x, z: p.z }))];
  return { points, segment: 0, progress: 0, done: points.length < 2 };
}

/** Walks `meters` further along the route; returns where the walker is now. */
export function advanceRoute(route: Route, meters: number): RoutePoint {
  let budget = Math.max(0, meters);
  while (route.segment < route.points.length - 1) {
    const a = route.points[route.segment] as RoutePoint;
    const b = route.points[route.segment + 1] as RoutePoint;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const left = length - route.progress;
    if (budget < left) {
      route.progress += budget;
      const t = length > 1e-9 ? route.progress / length : 1;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    }
    budget -= left;
    route.segment += 1;
    route.progress = 0;
  }
  route.done = true;
  const last = route.points[route.points.length - 1] as RoutePoint;
  return { x: last.x, z: last.z };
}
