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

export const PALETTE = {
  wood: '#c49a6c',
  woodDark: '#8c6a4f',
  ink: '#2f2b28',
  charcoal: '#3e4a5a',
  metal: '#a3a7ab',
  paper: '#f7f5ef',
  fabric: '#6f8f7a',
  terracotta: '#c8553d',
  mustard: '#e0a43a',
  plant: '#5f8f4e',
  plantLight: '#7fae5f',
  pot: '#d9b48f',
  screen: '#22303f',
  screenGlow: '#6d9bd6',
  wall: '#f3ede2',
  wallCap: '#cdbfa8',
  wallExterior: '#e9dfcf',
  ground: '#e4dbcc',
  slab: '#cfc3ae',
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
