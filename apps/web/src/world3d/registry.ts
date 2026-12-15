import type { Vector3 } from 'three';

/**
 * Render-side registry of world positions per entity id (avatars write, camera follow reads).
 * Lives outside React state on purpose: it may change every frame (Phase 2 movement).
 */
export const entityPositions = new Map<string, Vector3>();
