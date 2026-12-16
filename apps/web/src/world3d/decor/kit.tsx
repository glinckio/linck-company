import { useFrame } from '@react-three/fiber';
import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useUiStore } from '../../bridge/ui-store.ts';
import { FLOOR_Y, WALL_HEIGHT } from '../constants.ts';
import type { WallSegment } from '../environments/walls.ts';
import { FLOOR_LAYOUTS } from '../floors.ts';
import { GEO } from '../materials.ts';
import { computeAnchors, type DecorAnchors, type Spot } from './anchors.ts';

/*
 * Building blocks for themed decorations: placement, simple animations (refs + useFrame,
 * never React state) and instanced particles. Purely visual — the simulation never sees
 * any of this.
 */

const anchorCache = new Map<string, DecorAnchors>();

/** Decoration anchors of the floor being shown. */
export function useAnchors(): DecorAnchors {
  const floor = useUiStore((s) => s.floor);
  let a = anchorCache.get(floor);
  if (!a) {
    a = computeAnchors(FLOOR_LAYOUTS[floor]);
    anchorCache.set(floor, a);
  }
  return a;
}

/** Deterministic 0..1 noise per index (variety without Math.random). */
export function hash(i: number, salt = 0): number {
  const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Every n-th item (keeps decorations from crowding the room). */
export function every<T>(list: readonly T[], n: number, offset = 0): T[] {
  return list.filter((_, i) => (i + offset) % n === 0);
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();
/** Cached material with optional glow and transparency (the shared cache is opaque only). */
export function mat(
  color: string,
  {
    emissive,
    intensity = 1,
    opacity = 1,
  }: { emissive?: string; intensity?: number; opacity?: number } = {},
): THREE.MeshStandardMaterial {
  const key = `${color}|${emissive ?? ''}|${intensity}|${opacity}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.7,
      metalness: 0.05,
      flatShading: true,
      ...(emissive ? { emissive, emissiveIntensity: intensity } : {}),
      ...(opacity < 1 ? { transparent: true, opacity, depthWrite: false } : {}),
    });
    matCache.set(key, m);
  }
  return m;
}

type GeoName = keyof typeof GEO | 'plane' | 'torus' | 'ring';
const EXTRA_GEO = {
  plane: new THREE.PlaneGeometry(1, 1),
  torus: new THREE.TorusGeometry(0.5, 0.18, 8, 20),
  ring: new THREE.RingGeometry(0.42, 0.5, 32),
};
export function geo(name: GeoName): THREE.BufferGeometry {
  return name in EXTRA_GEO
    ? EXTRA_GEO[name as keyof typeof EXTRA_GEO]
    : GEO[name as keyof typeof GEO];
}

/** One mesh of a decoration. */
export function M({
  g = 'box',
  m,
  s,
  p = [0, 0, 0],
  r,
  shadow = false,
}: {
  g?: GeoName;
  m: THREE.Material;
  s: [number, number, number];
  p?: [number, number, number];
  r?: [number, number, number];
  shadow?: boolean;
}) {
  return (
    <mesh
      geometry={geo(g)}
      material={m}
      scale={s}
      position={p}
      {...(r ? { rotation: r } : {})}
      castShadow={shadow}
    />
  );
}

/** Places children at a spot, standing on the floor (y offset optional). */
export function At({ spot, y = 0, children }: { spot: Spot; y?: number; children: ReactNode }) {
  return (
    <group position={[spot.x, FLOOR_Y + y, spot.z]} rotation={[0, spot.rot, 0]}>
      {children}
    </group>
  );
}

/** Gentle floating up and down (and optional slow spin). */
export function Bob({
  amp = 0.12,
  speed = 1,
  phase = 0,
  spin = 0,
  children,
}: {
  amp?: number;
  speed?: number;
  phase?: number;
  spin?: number;
  children: ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const t = clock.elapsedTime * speed + phase;
    g.position.y = Math.sin(t) * amp;
    if (spin) g.rotation.y = clock.elapsedTime * spin + phase;
  });
  return (
    <group ref={ref} userData={LIVE}>
      {children}
    </group>
  );
}

/** Circles around the parent origin (bats, drones, fireflies). */
export function Orbit({
  radius,
  speed = 0.5,
  phase = 0,
  wobble = 0.2,
  children,
}: {
  radius: number;
  speed?: number;
  phase?: number;
  wobble?: number;
  children: ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const t = clock.elapsedTime * speed + phase;
    g.position.set(Math.cos(t) * radius, Math.sin(t * 2.3) * wobble, Math.sin(t) * radius);
    g.rotation.y = -t + (speed >= 0 ? 0 : Math.PI);
  });
  return (
    <group ref={ref} userData={LIVE}>
      {children}
    </group>
  );
}

/** Flickering glow (candles, torches, neon signs). Scales the flame. */
export function Flicker({
  speed = 9,
  phase = 0,
  children,
}: {
  speed?: number;
  phase?: number;
  children: ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const t = clock.elapsedTime * speed + phase;
    const k = 0.85 + Math.sin(t) * 0.08 + Math.sin(t * 2.7) * 0.07;
    g.scale.set(k, 0.9 + (k - 0.85) * 1.6, k);
  });
  return (
    <group ref={ref} userData={LIVE}>
      {children}
    </group>
  );
}

/** Wing flap: rotates children around Z back and forth (pass mirrored pairs). */
export function Flap({
  speed = 14,
  side,
  children,
}: {
  speed?: number;
  side: 1 | -1;
  children: ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current)
      ref.current.rotation.z = side * (0.2 + Math.sin(clock.elapsedTime * speed) * 0.6);
  });
  return (
    <group ref={ref} userData={LIVE}>
      {children}
    </group>
  );
}

/**
 * Drifting particles over the floor (petals, confetti, embers, snow…), one instanced mesh.
 * `rise` > 0 makes them float up instead of falling.
 */
export function Particles({
  count,
  width,
  depth,
  height = 3,
  colors,
  size = 0.08,
  g = 'plane',
  speed = 0.35,
  rise = false,
  glow = 0,
}: {
  count: number;
  width: number;
  depth: number;
  height?: number;
  colors: readonly string[];
  size?: number;
  g?: GeoName;
  speed?: number;
  rise?: boolean;
  glow?: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: (hash(i, 1) - 0.5) * width,
        z: (hash(i, 2) - 0.5) * depth,
        y: hash(i, 3) * height,
        v: 0.6 + hash(i, 4) * 0.8,
        spin: (hash(i, 5) - 0.5) * 4,
        sway: hash(i, 6) * Math.PI * 2,
      })),
    [count, width, depth, height],
  );
  // Glowing particles are unlit so each instance keeps its own bright color.
  const material = useMemo(
    () =>
      glow
        ? new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false })
        : new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6 }),
    [glow],
  );
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const c = new THREE.Color();
    seeds.forEach((_, i) => {
      mesh.setColorAt(i, c.set(colors[i % colors.length] ?? '#ffffff'));
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [seeds, colors]);
  const tmp = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }, delta) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = clock.elapsedTime;
    const step = Math.min(delta, 0.1) * speed;
    seeds.forEach((s, i) => {
      s.y += (rise ? 1 : -1) * step * s.v;
      if (s.y < 0) s.y += height;
      if (s.y > height) s.y -= height;
      tmp.position.set(
        s.x + Math.sin(t * 0.7 + s.sway) * 0.35,
        FLOOR_Y + 0.05 + s.y,
        s.z + Math.cos(t * 0.5 + s.sway) * 0.25,
      );
      tmp.rotation.set(t * s.spin, t * s.spin * 0.7, 0);
      tmp.scale.setScalar(size);
      tmp.updateMatrix();
      mesh.setMatrixAt(i, tmp.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo(g), material, count]} frustumCulled={false} />;
}

/** Small lights strung along the top of the walls (instanced, gently twinkling). */
export function Garland({
  runs,
  colors,
  spacing = 0.7,
  glow = 1.4,
  size = 0.09,
  exteriorOnly = false,
}: {
  runs: readonly WallSegment[];
  colors: readonly string[];
  spacing?: number;
  glow?: number;
  size?: number;
  exteriorOnly?: boolean;
}) {
  const points = useMemo(() => {
    const out: Array<[number, number, number]> = [];
    for (const w of runs) {
      if (exteriorOnly && !w.exterior) continue;
      const h = (w.exterior ? 1.45 : WALL_HEIGHT) + FLOOR_Y + 0.06;
      for (let c = w.from + spacing / 2; c < w.to; c += spacing) {
        out.push(w.axis === 'x' ? [c, h, w.line] : [w.line, h, c]);
      }
    }
    return out;
  }, [runs, spacing, exteriorOnly]);
  const ref = useRef<THREE.InstancedMesh>(null);
  // Unlit bulbs: every instance shows its own color at full brightness.
  const material = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const tmp = new THREE.Object3D();
    const c = new THREE.Color();
    points.forEach((p, i) => {
      tmp.position.set(...p);
      tmp.scale.setScalar(size);
      tmp.updateMatrix();
      mesh.setMatrixAt(i, tmp.matrix);
      mesh.setColorAt(i, c.set(colors[i % colors.length] ?? '#ffffff'));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [points, colors, size]);
  useFrame(({ clock }) => {
    material.color.setScalar(glow * (0.8 + Math.sin(clock.elapsedTime * 2.2) * 0.2));
  });
  return (
    <instancedMesh
      ref={ref}
      args={[geo('sphere'), material, Math.max(points.length, 1)]}
      frustumCulled={false}
    />
  );
}

/** Marks animated groups so `Baked` leaves their subtree alone. */
const LIVE = { live: true } as const;

/**
 * Merges every static mesh under `children` that shares a material (and shadow flag) into
 * one mesh after mount: hundreds of draw calls become a handful. Animated groups (Bob,
 * Orbit, Flicker, Flap) and instanced meshes are skipped and keep rendering as they are.
 */
export function Baked({ children }: { children: ReactNode }) {
  const source = useRef<THREE.Group>(null);
  const [baked, setBaked] = useState<THREE.Mesh[]>([]);
  useLayoutEffect(() => {
    const root = source.current;
    if (!root) return;
    root.updateMatrixWorld(true);
    const toLocal = root.matrixWorld.clone().invert();
    const buckets = new Map<
      string,
      { material: THREE.Material; shadow: boolean; geoms: THREE.BufferGeometry[] }
    >();
    const hidden: THREE.Mesh[] = [];
    const visit = (o: THREE.Object3D) => {
      if (o.userData.live) return;
      const mesh = o as THREE.Mesh;
      if (
        mesh.isMesh &&
        !(o as THREE.InstancedMesh).isInstancedMesh &&
        !Array.isArray(mesh.material)
      ) {
        const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        const g = src.applyMatrix4(toLocal.clone().multiply(mesh.matrixWorld));
        for (const name of Object.keys(g.attributes)) {
          if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
        }
        const key = `${mesh.material.uuid}:${mesh.castShadow}`;
        const bucket = buckets.get(key) ?? {
          material: mesh.material,
          shadow: mesh.castShadow,
          geoms: [],
        };
        bucket.geoms.push(g);
        buckets.set(key, bucket);
        hidden.push(mesh);
      }
      for (const child of o.children) visit(child);
    };
    visit(root);
    const meshes: THREE.Mesh[] = [];
    for (const { material, shadow, geoms } of buckets.values()) {
      const merged = mergeGeometries(geoms, false);
      for (const g of geoms) g.dispose();
      if (!merged) continue;
      const m = new THREE.Mesh(merged, material);
      m.castShadow = shadow;
      m.receiveShadow = true;
      meshes.push(m);
    }
    for (const m of hidden) m.visible = false;
    setBaked(meshes);
    return () => {
      for (const m of hidden) m.visible = true;
      for (const m of meshes) m.geometry.dispose();
    };
  }, []);
  return (
    <>
      <group ref={source}>{children}</group>
      {baked.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
    </>
  );
}
