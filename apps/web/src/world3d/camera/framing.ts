import type { Bounds } from '@empresa/core';

export interface Framing {
  center: { x: number; z: number };
  /** Radius (m) of the circle on the floor that must fit the view. */
  radius: number;
}

export function framingForBounds(b: Bounds, margin = 1.15): Framing {
  const w = b.max.x - b.min.x;
  const d = b.max.z - b.min.z;
  return {
    center: { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 },
    radius: (Math.hypot(w, d) / 2) * margin,
  };
}

/** Perspective: camera distance so a circle of `radius` fits both horizontal and vertical FOV. */
export function perspectiveDistance(radius: number, fovDeg: number, aspect: number): number {
  const halfV = (fovDeg * Math.PI) / 360;
  const halfH = Math.atan(Math.tan(halfV) * aspect);
  return radius / Math.tan(Math.min(halfV, halfH));
}

/** Orthographic (R3F default frustum = pixels): zoom = pixels per world unit. */
export function orthographicZoom(radius: number, widthPx: number, heightPx: number): number {
  return Math.min(widthPx, heightPx) / (2 * radius);
}
