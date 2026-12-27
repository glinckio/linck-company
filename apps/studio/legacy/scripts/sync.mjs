// Sincroniza um Reel com a narração real.
// Uso: node scripts/sync.mjs <pasta-do-video> <arquivo-em-public>
//   ex: node scripts/sync.mjs src/jsb/01-float jsb01.mp3
//
// Como funciona:
// 1. ffmpeg silencedetect acha os blocos de fala (trechos entre pausas).
// 2. O roteiro (captions do index.tsx) é quebrado em frases na pontuação.
// 3. Programação dinâmica casa grupos de frases com grupos de blocos,
//    minimizando a diferença entre duração esperada (pelo tamanho falado) e real.
// 4. Dentro de cada grupo, as palavras são espalhadas só pelo tempo com fala.
// Gera <pasta>/timings.ts.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [dir, audio] = process.argv.slice(2);
const audioPath = path.join("public", audio);

// ---------- 1. blocos de fala ----------
const err = spawnSync("ffmpeg", ["-hide_banner", "-i", audioPath, "-af", "silencedetect=noise=-35dB:d=0.22", "-f", "null", "-"], { encoding: "utf8" }).stderr;
const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", audioPath], { encoding: "utf8" }).trim());
const ss = [...err.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
const se = [...err.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
const blocks = [];
let cur = 0;
for (let i = 0; i < ss.length; i++) {
  if (ss[i] - cur > 0.08) blocks.push([cur, ss[i]]);
  cur = se[i] ?? dur;
}
if (dur - cur > 0.1) blocks.push([cur, dur]);

// ---------- 2. frases do roteiro ----------
const src = fs.readFileSync(path.join(dir, "index.tsx"), "utf8");
const scenes = [...src.matchAll(/id:\s*"(\w+)",\s*caption:\s*(["'])(.*?)\2,/gs)].map((m) => ({ id: m[1], caption: m[3] }));
if (!scenes.length) throw new Error("nenhuma cena encontrada em " + dir);

// forma falada de símbolos/números (peso = nº de letras faladas)
const SPOKEN = {
  "0.1": "zero vírgula um", "0.2": "zero vírgula dois", "0.3": "zero vírgula três", "1/3": "um terço",
  "0.333...": "zero vírgula três três três", "C#": "cê sharp", "Number.EPSILON": "number ponto épsilon",
  "==": "igual duplo", "===": "igual triplo", "![]": "não array", "0": "zero", "1": "um", "6": "seis", "7": "sete",
  "10": "dez", "10x": "dez vezes", "1,5": "um e meio", "78": "setenta e oito", "000": "zero zero zero",
  "1995": "mil novecentos e noventa e cinco", "typeof": "type of", "Object.freeze": "object ponto freeze",
  "tsc": "tê ésse cê", "API": "a pê i", "VS": "vê ésse", "Go": "gô",
  "2": "dois", "3": "três", "5": "cinco", "52": "cinquenta e dois", "NaN": "nan", "Number.isNaN": "number ponto is nan",
  "toSorted": "to sorted", "map(Number)": "map de number", "+": "mais", "toLowerCase": "to lower case",
  "Math.max()": "math ponto max", "Math.min()": "math ponto min", "Math.max": "math ponto max", "b": "bê", "n": "ene", "R": "erre", "RAG": "rag",
  "2025": "dois mil e vinte e cinco", "2026": "dois mil e vinte e seis", "FDE": "efe dê é", "FDEs": "efe dê és", "MIT": "eme i tê",
};
const bare = (w) => w.replace(/^["'“]+/, "").replace(/["'”]*[.,?!:;]*["'”]*$/, "").replace(/\.\.\.$/, "");
const weight = (w) => {
  const b = bare(w);
  return (SPOKEN[b] ?? SPOKEN[w] ?? b).length + 1;
};
const isEnd = (w) => /([.,?!:;]|\.\.\.)["'”]?$/.test(w) && !/^\d+\.\d+$/.test(w);

const phrases = []; // {scene, words[]}
for (const s of scenes) {
  let curP = [];
  for (const w of s.caption.split(/\s+/).filter(Boolean)) {
    curP.push(w);
    if (isEnd(w)) {
      phrases.push({ scene: s.id, words: curP });
      curP = [];
    }
  }
  if (curP.length) phrases.push({ scene: s.id, words: curP });
}
phrases.forEach((p) => (p.w = p.words.reduce((a, w) => a + weight(w), 0)));

// ---------- 3. DP: grupos de frases ↔ grupos de blocos ----------
const P = phrases.length, B = blocks.length;
const speech = blocks.reduce((a, [x, y]) => a + (y - x), 0);
const rate = speech / phrases.reduce((a, p) => a + p.w, 0); // s por unidade de peso
const MAXG = 4;
const INF = 1e18;
const cost = Array.from({ length: P + 1 }, () => Array(B + 1).fill(INF));
const back = Array.from({ length: P + 1 }, () => Array(B + 1).fill(null));
cost[0][0] = 0;
for (let i = 0; i <= P; i++)
  for (let j = 0; j <= B; j++) {
    if (cost[i][j] >= INF) continue;
    for (let a = 1; a <= MAXG && i + a <= P; a++) {
      let w = 0;
      for (let k = i; k < i + a; k++) w += phrases[k].w;
      for (let b = 1; b <= MAXG && j + b <= B; b++) {
        let d = 0;
        for (let k = j; k < j + b; k++) d += blocks[k][1] - blocks[k][0];
        // erro relativo + penalidade leve por agrupar (prefere 1↔1)
        const c = cost[i][j] + Math.pow((w * rate - d) / Math.max(0.6, d), 2) + 0.04 * (a - 1) + 0.04 * (b - 1);
        if (c < cost[i + a][j + b]) {
          cost[i + a][j + b] = c;
          back[i + a][j + b] = [a, b];
        }
      }
    }
  }
if (cost[P][B] >= INF) throw new Error(`não consegui alinhar ${P} frases com ${B} blocos`);
const groups = [];
for (let i = P, j = B; i > 0 || j > 0; ) {
  const [a, b] = back[i][j];
  groups.unshift({ ph: phrases.slice(i - a, i), bl: blocks.slice(j - b, j) });
  i -= a;
  j -= b;
}

// ---------- 4. espalhar palavras pelo tempo com fala ----------
const words = [];
const wordScene = [];
for (const g of groups) {
  const ws = g.ph.flatMap((p) => p.words.map((w) => ({ w, scene: p.scene })));
  const total = ws.reduce((a, x) => a + weight(x.w), 0);
  const speakDur = g.bl.reduce((a, [x, y]) => a + (y - x), 0);
  // converte "tempo de fala acumulado" em tempo absoluto
  const at = (t) => {
    for (const [x, y] of g.bl) {
      if (t <= y - x) return x + t;
      t -= y - x;
    }
    return g.bl[g.bl.length - 1][1];
  };
  let acc = 0;
  for (const x of ws) {
    const d = (speakDur * weight(x.w)) / total;
    words.push({ text: x.w, start: +at(acc + 0.001).toFixed(3), end: +at(acc + d).toFixed(3) });
    wordScene.push(x.scene);
    acc += d;
  }
}

const LEAD = 0.15;
const sceneOut = scenes.map((s, i) => {
  const idx = wordScene.map((sc, k) => (sc === s.id ? k : -1)).filter((k) => k >= 0);
  const start = words[idx[0]].start;
  return { id: s.id, start: i === 0 ? 0 : +Math.max(0, start - LEAD).toFixed(3), end: words[idx[idx.length - 1]].end };
});

const out = `// GERADO por scripts/sync.mjs a partir de public/${audio}. Não editar à mão.
import type { Timings } from "${path.relative(dir, "src/components/ReelVideo").split(path.sep).join("/")}";

export const TIMINGS: Timings = ${JSON.stringify({ audio, scenes: sceneOut, words })};
`;
fs.writeFileSync(path.join(dir, "timings.ts"), out);

console.log(`${dir}: ${P} frases ↔ ${B} blocos, áudio ${dur.toFixed(2)}s`);
for (const g of groups) {
  const t0 = g.bl[0][0].toFixed(2), t1 = g.bl[g.bl.length - 1][1].toFixed(2);
  const txt = g.ph.map((p) => p.words.join(" ")).join(" | ");
  console.log(`  ${t0.padStart(6)}–${t1.padEnd(6)} [${g.ph.length}:${g.bl.length}] ${txt.slice(0, 80)}`);
}
console.log("  cenas:", sceneOut.map((s) => `${s.id}@${s.start.toFixed(1)}`).join("  "));
