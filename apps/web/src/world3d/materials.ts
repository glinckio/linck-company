import * as THREE from 'three';

/**
 * Shared geometries and a material cache. Every visual piece is built from a handful of
 * unit primitives scaled per mesh, so the GPU sees few distinct geometries/materials.
 */
export const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
  pot: new THREE.CylinderGeometry(0.5, 0.36, 1, 12),
  sphere: new THREE.SphereGeometry(0.5, 16, 12),
  foliage: new THREE.IcosahedronGeometry(0.5, 0),
  cone: new THREE.ConeGeometry(0.5, 1, 4),
  octa: new THREE.OctahedronGeometry(0.5, 0),
} as const;
export type GeoKey = keyof typeof GEO;

/** Cool "tech office" palette (2026-12-15, director's choice: dark neon). */
export const PALETTE = {
  wood: '#c9d1dc',
  woodDark: '#6f7d94',
  ink: '#1b2234',
  charcoal: '#2c3850',
  metal: '#9aa6b8',
  paper: '#eef2f7',
  fabric: '#34446a',
  violet: '#8b5cf6',
  cyan: '#22d3ee',
  plant: '#3f8f6e',
  plantLight: '#5fb98d',
  pot: '#c3ccd9',
  screen: '#0e1628',
  screenGlow: '#38bdf8',
  wall: '#e6ebf2',
  wallCap: '#4b5b78',
  wallExterior: '#cdd6e3',
  ground: '#141c30',
  slab: '#26314b',
  /** Selection / highlight glow. */
  accent: '#22d3ee',
} as const;

const cache = new Map<string, THREE.MeshStandardMaterial>();

export function material(
  color: string,
  emissive?: string,
  emissiveIntensity = 0.6,
): THREE.MeshStandardMaterial {
  const key = `${color}|${emissive ?? ''}|${emissiveIntensity}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.82,
      metalness: 0.02,
      flatShading: true,
      ...(emissive ? { emissive, emissiveIntensity } : {}),
    });
    cache.set(key, m);
  }
  return m;
}

export function materialCount(): number {
  return cache.size;
}
