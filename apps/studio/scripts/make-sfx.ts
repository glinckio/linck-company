/**
 * Synthesizes the channel's sound effects from math (no samples, so no third-party rights).
 * Usage: node scripts/make-sfx.ts   → public/sfx/*.wav
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RATE = 44_100;
const out = fileURLToPath(new URL('../public/sfx/', import.meta.url));

// Fixed seed: the same files on every run.
let seed = 7;
const noise = () => {
  seed = (seed * 16_807) % 2_147_483_647;
  return (seed / 2_147_483_647) * 2 - 1;
};

function render(seconds: number, sample: (t: number, k: number) => number): Buffer {
  const n = Math.floor(seconds * RATE);
  const raw = Array.from({ length: n }, (_, i) => sample(i / RATE, i / n));
  const peak = Math.max(...raw.map(Math.abs), 1e-6);
  const data = Buffer.alloc(44 + n * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + n * 2, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(n * 2, 40);
  raw.forEach((v, i) => {
    data.writeInt16LE(Math.round((v / peak) * 0.8 * 32_767), 44 + i * 2);
  });
  return data;
}

const sine = (f: number, t: number) => Math.sin(2 * Math.PI * f * t);

/** Noise through a one-pole low-pass whose cutoff (0..1) changes with progress. */
function sweep(seconds: number, cutoff: (k: number) => number, env: (k: number) => number) {
  let y = 0;
  return render(seconds, (_, k) => {
    y += cutoff(k) * (noise() - y);
    return y * env(k);
  });
}

const note = (f: number) =>
  render(
    0.45,
    (t) => (sine(f, t) + 0.35 * sine(f * 2, t)) * Math.exp(-t * 9) * Math.min(1, t * 400),
  );

const FX: Record<string, Buffer> = {
  thud: render(
    0.35,
    (t) =>
      sine(52 + 90 * Math.exp(-t * 32), t) * Math.exp(-t * 13) + noise() * 0.18 * Math.exp(-t * 90),
  ),
  whoosh: sweep(
    0.42,
    (k) => 0.03 + 0.22 * Math.sin(Math.PI * k),
    (k) => Math.sin(Math.PI * k) ** 2,
  ),
  paper: sweep(
    0.5,
    (k) => 0.35 + 0.25 * Math.sin(k * 40),
    (k) => Math.sin(Math.PI * k) * (0.6 + 0.4 * Math.sin(k * 60)),
  ),
  tick: render(0.05, (t) => (noise() * 0.6 + sine(1900, t)) * Math.exp(-t * 130)),
  wrong: render(
    0.5,
    (t) =>
      Math.sign(sine(t < 0.17 ? 196 : 147, t)) * 0.5 * Math.exp(-(t % 0.17) * 6) * Math.exp(-t * 3),
  ),
  note1: note(523.25),
  note2: note(659.25),
  note3: note(783.99),
};

mkdirSync(out, { recursive: true });
for (const [name, wav] of Object.entries(FX)) writeFileSync(`${out}${name}.wav`, wav);
console.log(`${Object.keys(FX).length} efeitos em public/sfx`);
