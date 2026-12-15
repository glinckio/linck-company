// Pipeline offline dos personagens (Fase 2). NÃO faz parte do build do app.
//
// Converte os pacotes CC0 da Quaternius (Universal Base Characters [Standard] e
// Universal Animation Library [Standard]) nos GLBs servidos em
// apps/web/public/models/characters. Veja docs/ASSETS.md.
//
// Uso (as dependências ficam numa pasta de ferramentas fora do repositório):
//   npm i @gltf-transform/core@4 @gltf-transform/functions@4 @gltf-transform/extensions@4 sharp
//   node build-characters.mjs <pasta UBC Standard> <UAL1_Standard.glb> <pasta de saída>

import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, resample, textureCompress } from '@gltf-transform/functions';
import sharp from 'sharp';

const [ubcDir, ualGlb, outDir] = process.argv.slice(2);
if (!ubcDir || !ualGlb || !outDir) {
  console.error('uso: node build-characters.mjs <UBC dir> <UAL1_Standard.glb> <out dir>');
  process.exit(1);
}

/** Clipes usados pelo app (versão sem root motion: o deslocamento é feito em código). */
const CLIPS = [
  'Idle_Loop',
  'Idle_Talking_Loop',
  'Walk_Loop',
  'Walk_Formal_Loop',
  'Sitting_Enter',
  'Sitting_Exit',
  'Sitting_Idle_Loop',
  'Sitting_Talking_Loop',
  'Interact',
];

const HAIRS = [
  'Hair_SimpleParted',
  'Hair_Buzzed',
  'Hair_BuzzedFemale',
  'Hair_Long',
  'Hair_Buns',
  'Hair_Beard',
];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await mkdir(outDir, { recursive: true });

const compress = [
  textureCompress({
    encoder: sharp,
    targetFormat: 'webp',
    slots: /baseColor/,
    resize: [1024, 1024],
  }),
  textureCompress({
    encoder: sharp,
    targetFormat: 'webp',
    slots: /^(?!baseColor)/,
    resize: [512, 512],
  }),
];

/**
 * Lê um .gltf com recursos externos. Alguns arquivos do pacote referenciam
 * texturas `X_png.png` que não existem (o arquivo real é `X.png`): corrige a URI.
 */
async function readGltf(file) {
  const dir = dirname(file);
  const json = JSON.parse(await readFile(file, 'utf8'));
  const resources = {};
  for (const res of [...(json.buffers ?? []), ...(json.images ?? [])]) {
    if (!res.uri) continue;
    if (!existsSync(join(dir, res.uri))) {
      const fixed = res.uri.replace(/_png\.png$/, '.png');
      if (!existsSync(join(dir, fixed))) throw new Error(`recurso ausente: ${res.uri}`);
      res.uri = fixed;
    }
    resources[res.uri] = new Uint8Array(await readFile(join(dir, res.uri)));
  }
  return io.readJSON({ json, resources });
}

async function save(doc, name) {
  const bytes = await io.writeBinary(doc);
  await writeFile(join(outDir, name), bytes);
  console.log(`${name.padEnd(28)} ${(bytes.byteLength / 1024).toFixed(0)} KB`);
}

// --- Corpos: 2 modelos x 2 tons de pele -------------------------------------
const bodies = [
  {
    src: 'Superhero_Male_FullBody.gltf',
    out: 'body_m',
    light: 'T_Superhero_Male_Ligh.png',
    dark: 'T_Superhero_Male_Dark.png',
  },
  {
    src: 'Superhero_Female_FullBody.gltf',
    out: 'body_f',
    light: 'T_Superhero_Female_Light_BaseColor.png',
    dark: 'T_Superhero_Female_Dark_BaseColor.png',
  },
];
for (const body of bodies) {
  for (const tone of ['dark', 'light']) {
    const doc = await readGltf(join(ubcDir, 'Base Characters', 'Godot - UE', body.src));
    if (tone === 'light') {
      const tex = doc
        .getRoot()
        .listTextures()
        .find((t) => t.getURI().endsWith(body.dark));
      if (!tex) throw new Error(`textura ${body.dark} não encontrada em ${body.src}`);
      const lightPng = await readFile(join(ubcDir, 'Base Characters', 'Textures', body.light));
      tex.setImage(new Uint8Array(lightPng)).setURI(body.light);
    }
    await doc.transform(prune(), dedup(), ...compress);
    await save(doc, `${body.out}_${tone}.glb`);
  }
}

// --- Cabelos (riggados ao osso Head, mesmo esqueleto dos corpos) ------------
for (const hair of HAIRS) {
  const doc = await readGltf(
    join(ubcDir, 'Hairstyles', 'Rigged to Head Bone', 'glTF (Godot -Unreal)', `${hair}.gltf`),
  );
  await doc.transform(prune(), dedup(), ...compress);
  await save(doc, `${hair.toLowerCase()}.glb`);
}

// --- Animações: só os clipes usados, sem a malha do manequim ----------------
{
  const doc = await io.read(ualGlb);
  const root = doc.getRoot();
  for (const anim of root.listAnimations()) {
    if (!CLIPS.includes(anim.getName())) anim.dispose();
  }
  const missing = CLIPS.filter((c) => !root.listAnimations().some((a) => a.getName() === c));
  if (missing.length) throw new Error(`clipes ausentes: ${missing.join(', ')}`);
  for (const node of root.listNodes()) {
    if (node.getMesh()) {
      node.getMesh().dispose();
      node.dispose();
    }
  }
  for (const skin of root.listSkins()) skin.dispose();
  await doc.transform(resample(), prune({ keepLeaves: true }), dedup());
  await save(doc, 'animations.glb');
}
