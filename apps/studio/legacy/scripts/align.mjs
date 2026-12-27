// Alinha o roteiro à narração usando as pausas (ffmpeg silencedetect).
// Uso: node scripts/align.mjs <alinhamento.json>
// O JSON lista, em ordem, cada trecho falado (texto da legenda) e a cena a que pertence.
// Cada trecho precisa corresponder a um bloco de fala entre pausas.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";

const cfg = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const audioPath = `public/${cfg.audio}`;

const err = spawnSync("ffmpeg", ["-hide_banner", "-i", audioPath, "-af", `silencedetect=noise=${cfg.noise ?? "-35dB"}:d=${cfg.minPause ?? 0.25}`, "-f", "null", "-"], { encoding: "utf8" }).stderr;
const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", audioPath], { encoding: "utf8" }).trim());

const starts = [...err.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
const ends = [...err.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);

// blocos de fala = intervalos entre silêncios
const speech = [];
let cur = 0;
for (let i = 0; i < starts.length; i++) {
  if (starts[i] - cur > 0.05) speech.push([cur, starts[i]]);
  cur = ends[i] ?? dur;
}
if (dur - cur > 0.1) speech.push([cur, dur]);

if (speech.length !== cfg.segments.length) {
  console.error(`Blocos de fala detectados: ${speech.length}, trechos no roteiro: ${cfg.segments.length}`);
  speech.forEach(([a, b], i) => console.error(i + 1, a.toFixed(2), b.toFixed(2)));
  process.exit(1);
}

// peso de cada palavra = tamanho falado (siglas/números usam a forma falada)
const spoken = cfg.spoken ?? {};
const weight = (w) => {
  const bare = w.replace(/[.,?!:]+$/, "");
  return (spoken[bare] ?? bare).length + 1;
};

const words = [];
const sceneStart = {};
const sceneEnd = {};
cfg.segments.forEach((seg, i) => {
  const [a, b] = speech[i];
  const ws = seg.text.split(/\s+/).filter(Boolean);
  const total = ws.reduce((s, w) => s + weight(w), 0);
  let t = a;
  for (const w of ws) {
    const d = ((b - a) * weight(w)) / total;
    words.push({ text: w, start: +t.toFixed(3), end: +(t + d).toFixed(3) });
    t += d;
  }
  sceneStart[seg.scene] ??= a;
  sceneEnd[seg.scene] = b;
});

const LEAD = 0.15; // cena entra um pouco antes da fala
const scenes = Object.keys(sceneStart).map((id, i) => ({
  id,
  start: i === 0 ? 0 : +(sceneStart[id] - LEAD).toFixed(3),
  end: +sceneEnd[id].toFixed(3),
}));

const out = `// GERADO por scripts/align.mjs a partir de public/${cfg.audio}. Não editar à mão.
import type { SceneId } from "./script";

export type Timings = {
  audio: string;
  scenes: { id: SceneId; start: number; end: number }[];
  words: { text: string; start: number; end: number }[];
} | null;

export const TIMINGS: Timings = ${JSON.stringify({ audio: cfg.audio, scenes, words }, null, 2)};
`;
fs.writeFileSync(cfg.out, out);
console.log(`ok: ${speech.length} blocos, ${words.length} palavras, áudio ${dur.toFixed(2)}s`);
scenes.forEach((s) => console.log(s.id.padEnd(8), s.start.toFixed(2), "→", s.end.toFixed(2)));
