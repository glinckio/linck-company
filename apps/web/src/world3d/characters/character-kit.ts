import type { EmployeeAppearance, HairStyle } from '@empresa/core';
import {
  BufferAttribute,
  Color,
  type Material,
  type MeshStandardMaterial,
  type Object3D,
  Skeleton,
  type SkinnedMesh,
} from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { PALETTE } from '../../theme/palette.ts';

/**
 * Rigged characters built from the Quaternius CC0 kits (see docs/ASSETS.md). All bodies,
 * hairstyles and clips share one 65-bone humanoid skeleton, so clips apply directly.
 */
const BASE = '/models/characters/';
export const ANIMATIONS_URL = `${BASE}animations.glb`;

const BODY_FILE = { BODY_A: 'body_m', BODY_B: 'body_f' } as const;

/** Skin tone → texture variant + multiplier applied to the skin only. */
export const SKIN_TONES: ReadonlyArray<{ texture: 'light' | 'dark'; tint: string }> = [
  { texture: 'light', tint: '#ffffff' },
  { texture: 'light', tint: '#e0bb9c' },
  { texture: 'dark', tint: '#ffffff' },
  { texture: 'dark', tint: '#a07e6c' },
];

const HAIR_FILES: Record<HairStyle, readonly string[]> = {
  SHORT: ['hair_simpleparted'],
  BUZZED: ['hair_buzzed'],
  BUZZED_SOFT: ['hair_buzzedfemale'],
  LONG: ['hair_long'],
  BUNS: ['hair_buns'],
  SHORT_BEARD: ['hair_simpleparted', 'hair_beard'],
  BUZZED_BEARD: ['hair_buzzed', 'hair_beard'],
};

export function bodyUrl(a: Pick<EmployeeAppearance, 'body' | 'skinTone'>): string {
  const tone = SKIN_TONES[a.skinTone] ?? SKIN_TONES[0];
  return `${BASE}${BODY_FILE[a.body]}_${tone?.texture ?? 'light'}.glb`;
}

export function hairUrls(style: HairStyle): string[] {
  return HAIR_FILES[style].map((f) => `${BASE}${f}.glb`);
}

/** Every file the office may need, for preloading. */
export function allCharacterUrls(): string[] {
  const bodies = Object.values(BODY_FILE).flatMap((b) => [
    `${BASE}${b}_light.glb`,
    `${BASE}${b}_dark.glb`,
  ]);
  const hairs = [...new Set(Object.values(HAIR_FILES).flat())].map((f) => `${BASE}${f}.glb`);
  return [ANIMATIONS_URL, ...bodies, ...hairs];
}

// --- Clothing ---------------------------------------------------------------------------
// The base bodies ship in underwear. We dress them procedurally: each vertex is tagged by
// the bones that move it (torso/arms → shirt, hips/legs → trousers, feet → shoes) and the
// shader paints those regions. Head, neck and hands keep the skin texture.

const SHIRT_BONES = /^(spine_0[123]|clavicle_[lr]|upperarm_[lr]|lowerarm_[lr])$/;
const PANTS_BONES = /^(pelvis|thigh_[lr]|calf_[lr])$/;
const SHOE_BONES = /^(foot_[lr]|ball_[lr]|ball_leaf_[lr])$/;

/** Per-vertex weights (shirt, trousers, shoes) from the skinning data. Cached on the geometry. */
export function ensureClothingAttribute(mesh: SkinnedMesh): void {
  const geo = mesh.geometry;
  if (geo.getAttribute('clothW')) return;
  const idx = geo.getAttribute('skinIndex');
  const wgt = geo.getAttribute('skinWeight');
  const bones = mesh.skeleton.bones.map((b) => b.name);
  const out = new Float32Array(idx.count * 3);
  for (let v = 0; v < idx.count; v++) {
    for (let k = 0; k < 4; k++) {
      const name = bones[idx.getComponent(v, k)] ?? '';
      const w = wgt.getComponent(v, k);
      if (SHIRT_BONES.test(name)) out[v * 3] = (out[v * 3] ?? 0) + w;
      else if (PANTS_BONES.test(name)) out[v * 3 + 1] = (out[v * 3 + 1] ?? 0) + w;
      else if (SHOE_BONES.test(name)) out[v * 3 + 2] = (out[v * 3 + 2] ?? 0) + w;
    }
  }
  geo.setAttribute('clothW', new BufferAttribute(out, 3));
}

export interface Outfit {
  shirt: string;
  pants: string;
  shoes: string;
}

interface ClothingUniforms {
  uSkinTint: { value: Color };
  uShirt: { value: Color };
  uPants: { value: Color };
  uShoes: { value: Color };
}

function clothingMaterial(base: MeshStandardMaterial, skinTint: string, outfit: Outfit) {
  const m = base.clone();
  m.normalMap = null;
  m.roughnessMap = null;
  m.metalnessMap = null;
  m.roughness = 0.78;
  m.metalness = 0;
  m.side = 0; // FrontSide: the bodies are closed meshes
  const uniforms: ClothingUniforms = {
    uSkinTint: { value: new Color(skinTint) },
    uShirt: { value: new Color(outfit.shirt) },
    uPants: { value: new Color(outfit.pants) },
    uShoes: { value: new Color(outfit.shoes) },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 clothW;\nvarying vec3 vClothW;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvClothW = clothW;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uSkinTint;\nuniform vec3 uShirt;\nuniform vec3 uPants;\nuniform vec3 uShoes;\nvarying vec3 vClothW;',
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 c = diffuseColor.rgb * uSkinTint;
          c = mix(c, uShirt, smoothstep(0.42, 0.58, vClothW.x));
          c = mix(c, uPants, smoothstep(0.42, 0.58, vClothW.y));
          c = mix(c, uShoes, smoothstep(0.42, 0.58, vClothW.z));
          diffuseColor.rgb = c;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'empresa-clothing-v1';
  return m;
}

function hairMaterial(base: MeshStandardMaterial, color: string) {
  const m = base.clone();
  m.normalMap = null;
  m.roughness = 0.7;
  const uniforms = { uHair: { value: new Color(color) } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHair;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          // Recolor: keep the strand detail (luminance), replace the hue.
          float l = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          diffuseColor.rgb = uHair * clamp(0.45 + l * 2.2, 0.45, 1.5);
        }`,
      );
  };
  m.customProgramCacheKey = () => 'empresa-hair-v1';
  return m;
}

export interface CharacterInstance {
  root: Object3D;
  /** Materials owned by this instance (dispose on unmount; tint for highlight). */
  materials: MeshStandardMaterial[];
  bones: Map<string, Object3D>;
  dispose(): void;
}

const noRaycast = () => {};

/** Builds an independent, animatable character (own skeleton, own materials). */
export function buildCharacter(
  body: GLTF,
  hairs: readonly GLTF[],
  look: EmployeeAppearance,
  outfit: Outfit,
): CharacterInstance {
  const root = SkeletonUtils.clone(body.scene);
  const tone = SKIN_TONES[look.skinTone] ?? SKIN_TONES[0];
  const materials: MeshStandardMaterial[] = [];
  const bones = new Map<string, Object3D>();
  let bodyMesh: SkinnedMesh | null = null;

  root.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    mesh.raycast = noRaycast; // picking uses a cheap proxy instead
    const mat = mesh.material as MeshStandardMaterial;
    if (/Superhero/i.test(mat.name)) {
      ensureClothingAttribute(mesh);
      mesh.material = clothingMaterial(mat, tone?.tint ?? '#ffffff', outfit);
      mesh.castShadow = true;
      bodyMesh = mesh;
      for (const b of mesh.skeleton.bones) bones.set(b.name, b);
    } else if (/Hair/i.test(mat.name)) {
      mesh.material = hairMaterial(mat, look.hairColor); // eyebrows
    } else {
      return; // eyes keep the shared material
    }
    materials.push(mesh.material as MeshStandardMaterial);
  });

  const parent = (bodyMesh as SkinnedMesh | null)?.parent ?? root;
  for (const gltf of hairs) {
    gltf.scene.traverse((o) => {
      const src = o as SkinnedMesh;
      if (!src.isSkinnedMesh) return;
      const mesh = src.clone() as SkinnedMesh;
      mesh.raycast = noRaycast;
      const mat = hairMaterial(src.material as MeshStandardMaterial, look.hairColor);
      mesh.material = mat;
      mesh.castShadow = true;
      materials.push(mat);
      // Rebind the hair to this character's bones (same names, hair's own bind pose).
      const skeleton = new Skeleton(
        src.skeleton.bones.map((b) => (bones.get(b.name) ?? b) as never),
        src.skeleton.boneInverses.map((m) => m.clone()),
      );
      mesh.bind(skeleton, src.bindMatrix.clone());
      parent.add(mesh);
    });
  }

  return {
    root,
    materials,
    bones,
    dispose() {
      for (const m of materials) (m as Material).dispose();
    },
  };
}

/** Updates the per-instance colors without rebuilding (department change, etc.). */
export function setHighlight(instance: CharacterInstance, mode: 'none' | 'hover' | 'selected') {
  for (const m of instance.materials) {
    if (mode === 'selected') m.emissive.set(PALETTE.accent);
    else if (mode === 'hover') m.emissive.set('#ffffff');
    else m.emissive.set('#000000');
    m.emissiveIntensity = mode === 'selected' ? 0.35 : mode === 'hover' ? 0.12 : 0;
  }
}
