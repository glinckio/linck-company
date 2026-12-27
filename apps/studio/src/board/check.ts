import { SHOT_KINDS, type Shot, problems as shotProblems } from '../lib/storyboard.ts';
import type { Word } from '../lib/words.ts';
import {
  type Box,
  boxOf,
  cameraAt,
  contentOf,
  durationOf,
  FPS,
  type Pose,
  poseOf,
  SIZE,
  secondsOf,
} from './timing.ts';
import {
  ACTOR_TYPES,
  type Actor,
  type Board,
  COLORS,
  EASES,
  ENTERS,
  type Example,
  ICONS,
  SOUNDS,
  type VideoInput,
} from './types.ts';

/** Text is readable on a phone from this size up. */
const MIN_SIZE = 40;
const MAX_ACTORS = 60;
const MAX_MOVES = 30;
/** Seconds the picture may go without any event. */
const MAX_STILL = 2.2;
/** Captions live below this line; the Shorts player covers what is further down. */
const FLOOR_Y = 1370;
const MAX_REPORT = 25;
/** Whole scenes in a row a piece may sit through without doing anything. */
const MAX_IDLE_SHOTS = 2;
/** Frames two texts may share a place while one replaces the other. */
const MAX_CROSSING = 6;
/** Pixels around a piece that count as the same place on screen. */
const NEAR = 120;

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isText = (v: unknown, max: number, min = 1): v is string =>
  typeof v === 'string' && v.trim().length >= min && v.length <= max;

const RANGE: Record<string, [number, number]> = {
  x: [-1200, 2300],
  y: [-1200, 3200],
  x2: [-1200, 2300],
  y2: [-1200, 3200],
  w: [0, 1400],
  h: [0, 1800],
  scale: [0, 6],
  rotate: [-720, 720],
  opacity: [0, 1],
  line: [0, 40],
};

const MOVE_KEYS = new Set([...Object.keys(RANGE), 'at', 'delay', 'dur', 'ease', 'color', 'text']);
const ACTOR_KEYS = new Set([
  ...Object.keys(RANGE),
  ...['id', 'type', 'from', 'until', 'enter', 'size', 'font', 'icon', 'example', 'on', 'moves'],
  ...['color', 'text'],
]);
/** A field the renderer would ignore must come back to the agent, not vanish on screen. */
const unknownKeys = (v: Raw, known: ReadonlySet<string>) =>
  Object.keys(v)
    .filter((k) => !known.has(k))
    .slice(0, 5)
    .map((k) => k.slice(0, 20));

/** Shape of an untrusted board. An empty list means it is safe to measure and to draw. */
export function shapeProblems(raw: unknown, words: readonly Word[], examples: readonly Example[]) {
  const out: string[] = [];
  if (!isObj(raw)) return ['a resposta não é um objeto'];
  const moment = (v: unknown, where: string) => {
    if (!isObj(v)) return void out.push(`${where}: momento inválido`);
    if (!Number.isInteger(v.at) || !isNum(v.at, 0, words.length - 1)) {
      out.push(`${where}: "at" deve ser um número de palavra entre 0 e ${words.length - 1}`);
    }
    if (v.delay !== undefined && !isNum(v.delay, -3, 6)) out.push(`${where}: "delay" inválido`);
  };
  const animated = (v: Raw, where: string) => {
    for (const [key, [min, max]] of Object.entries(RANGE)) {
      if (v[key] !== undefined && !isNum(v[key], min, max)) {
        out.push(`${where}: "${key}" deve ficar entre ${min} e ${max}`);
      }
    }
    if (v.color !== undefined && !COLORS.includes(v.color as never)) {
      out.push(`${where}: cor desconhecida "${String(v.color).slice(0, 20)}"`);
    }
    if (v.text !== undefined && (typeof v.text !== 'string' || v.text.length > 600)) {
      out.push(`${where}: "text" inválido`);
    }
  };

  if (!Array.isArray(raw.shots) || raw.shots.length < 4 || raw.shots.length > 16) {
    out.push('"shots" precisa ter de 4 a 16 cenas');
  } else {
    raw.shots.forEach((s: unknown, i) => {
      const where = `cena ${isObj(s) && typeof s.id === 'string' ? s.id.slice(0, 30) : i}`;
      if (!isObj(s)) {
        out.push(`${where}: inválida`);
        return;
      }
      if (!isText(s.id, 40)) out.push(`${where}: falta "id"`);
      if (!SHOT_KINDS.includes(s.kind as never)) out.push(`${where}: "kind" desconhecido`);
      if (!isText(s.teaches, 300) || !isText(s.moves, 300)) {
        out.push(`${where}: "teaches" e "moves" são obrigatórios (até 300 letras)`);
      }
      if (s.paper !== undefined && typeof s.paper !== 'boolean') out.push(`${where}: "paper"`);
      moment(s, where);
    });
  }
  if (!Array.isArray(raw.actors) || raw.actors.length < 3 || raw.actors.length > MAX_ACTORS) {
    out.push(`"actors" precisa ter de 3 a ${MAX_ACTORS} peças`);
  } else {
    const ids = new Set<string>();
    for (const [i, a] of raw.actors.entries()) {
      const where = `peça ${isObj(a) && typeof a.id === 'string' ? a.id.slice(0, 40) : i}`;
      if (!isObj(a)) {
        out.push(`${where}: inválida`);
        continue;
      }
      if (!isText(a.id, 40)) out.push(`${where}: falta "id"`);
      else if (ids.has(a.id)) out.push(`${where}: "id" repetido`);
      else ids.add(a.id);
      if (!ACTOR_TYPES.includes(a.type as never)) out.push(`${where}: "type" desconhecido`);
      if (a.x === undefined || a.y === undefined) out.push(`${where}: faltam "x" e "y"`);
      animated(a, where);
      const extra = unknownKeys(a, ACTOR_KEYS);
      if (extra.length) out.push(`${where}: campo que não existe: ${extra.join(', ')}`);
      if (a.from !== undefined) moment(a.from, `${where} from`);
      if (a.until !== undefined) moment(a.until, `${where} until`);
      if (a.enter !== undefined && !ENTERS.includes(a.enter as never)) {
        out.push(`${where}: "enter" desconhecido`);
      }
      if (a.size !== undefined && !isNum(a.size, MIN_SIZE, 420)) {
        out.push(`${where}: "size" deve ficar entre ${MIN_SIZE} e 420`);
      }
      if (a.font !== undefined && !['title', 'mono', 'serif'].includes(a.font as string)) {
        out.push(`${where}: "font" desconhecida`);
      }
      if (a.type === 'icon' && !ICONS.includes(a.icon as never)) {
        out.push(`${where}: "icon" desconhecido`);
      }
      if (a.on !== undefined && typeof a.on !== 'string') out.push(`${where}: "on" inválido`);
      if (a.example !== undefined && !examples.some((e) => e.id === a.example)) {
        out.push(`${where}: o exemplo "${String(a.example).slice(0, 30)}" não existe`);
      }
      if (a.type === 'terminal' && a.example === undefined) {
        out.push(`${where}: terminal só mostra saída real; indique "example"`);
      }
      if (a.moves !== undefined) {
        if (!Array.isArray(a.moves) || a.moves.length > MAX_MOVES) {
          out.push(`${where}: "moves" inválido`);
        } else {
          for (const [n, m] of a.moves.entries()) {
            const at = `${where} movimento ${n + 1}`;
            moment(m, at);
            if (!isObj(m)) continue;
            animated(m, at);
            const extra = unknownKeys(m, MOVE_KEYS);
            if (extra.length) {
              const hint = extra.includes('size') ? ' ("size" não muda no meio; use "scale")' : '';
              out.push(`${at}: campo que não existe: ${extra.join(', ')}${hint}`);
            }
            if (m.dur !== undefined && !isNum(m.dur, 0, 8)) out.push(`${at}: "dur" inválido`);
            if (m.ease !== undefined && !EASES.includes(m.ease as never)) {
              out.push(`${at}: "ease" desconhecido`);
            }
          }
        }
      }
    }
  }
  for (const [key, max] of [
    ['camera', 30],
    ['sounds', 60],
  ] as const) {
    const list = raw[key];
    if (list === undefined) continue;
    if (!Array.isArray(list) || list.length > max) {
      out.push(`"${key}" inválido`);
      continue;
    }
    list.forEach((m: unknown, i) => {
      moment(m, `${key} ${i + 1}`);
      if (!isObj(m)) return;
      if (key === 'sounds' && !SOUNDS.includes(m.name as never)) {
        out.push(`som ${i + 1}: "name" desconhecido`);
      }
      if (key === 'camera') {
        const ok =
          (m.x === undefined || isNum(m.x, 0, 1080)) &&
          (m.y === undefined || isNum(m.y, 0, 1920)) &&
          (m.zoom === undefined || isNum(m.zoom, 0.6, 2.2)) &&
          (m.dur === undefined || isNum(m.dur, 0, 8));
        if (!ok) out.push(`câmera ${i + 1}: valor fora do limite`);
      }
    });
  }
  moment({ at: raw.brandAt }, 'brandAt');
  if (!isObj(raw.thumbnail) || !isText(raw.thumbnail.text, 40)) {
    out.push('"thumbnail" precisa de "at" e "text" (até 40 letras)');
  } else moment(raw.thumbnail, 'thumbnail');
  return out;
}

/** The board's shots in seconds, for the storyboard gate. */
export function shotsOf(board: Board, words: readonly Word[]): Shot[] {
  const brand = secondsOf({ at: board.brandAt }, words);
  const list = board.shots
    .filter((s) => s.kind !== 'brand')
    .map((s) => ({ ...s, from: s.at === 0 ? 0 : secondsOf(s, words) }));
  const shots: Shot[] = list.map((s, i) => ({
    id: s.id,
    kind: s.kind,
    from: s.from,
    to: list[i + 1]?.from ?? brand,
    teaches: s.teaches,
    moves: s.moves,
  }));
  shots.push({
    id: 'marca',
    kind: 'brand',
    from: brand,
    to: durationOf(words),
    teaches: 'Quem fez o vídeo.',
    moves: 'As letras do canal montam na tela.',
  });
  return shots;
}

const TEXTUAL: readonly Actor['type'][] = ['text', 'code', 'terminal', 'card', 'block', 'browser'];
/** Drawn even without text, so an edge can cut them too. */
const FRAMED: readonly Actor['type'][] = ['card', 'block', 'browser'];
const area = (b: Box) => Math.max(0, b.r - b.l) * Math.max(0, b.b - b.t);
const overlap = (a: Box, b: Box) =>
  area({
    l: Math.max(a.l, b.l),
    t: Math.max(a.t, b.t),
    r: Math.min(a.r, b.r),
    b: Math.min(a.b, b.b),
  });

/** What would look wrong on screen: text cut, piled up, or a picture that stops. */
export function pictureProblems({ board, words, examples }: VideoInput): string[] {
  const out = shotProblems(shotsOf(board, words), durationOf(words));
  const brand = secondsOf({ at: board.brandAt }, words);
  const total = durationOf(words);
  if (total - brand > 5) out.push('brandAt: o encerramento do canal passa de 5 s');
  if (total - brand < 1.5) out.push('brandAt: o encerramento precisa de pelo menos 1,5 s');
  const byId = new Map(board.actors.map((a) => [a.id, a]));
  for (const a of board.actors) {
    if (a.on && !byId.has(a.on)) out.push(`peça ${a.id}: "on" aponta para uma peça que não existe`);
  }
  const related = (a: Actor, b: Actor) =>
    a.on === b.id || b.on === a.id || (a.on !== undefined && a.on === b.on);

  const cut = new Set<string>();
  const piled = new Set<string>();
  const blank: number[] = [];
  // Half a second at a time, a little after each step so entrances have settled.
  for (let t = 0.5; t < brand - 0.2; t += 0.5) {
    const frame = Math.round(t * FPS);
    const cam = cameraAt(board, frame, words);
    const seen: Array<{ a: Actor; box: Box }> = [];
    let shown = 0;
    for (const a of board.actors) {
      const pose = poseOf(a, frame, words);
      if (!pose.visible || pose.left > 0 || pose.opacity < 0.35 || pose.scale < 0.05) continue;
      shown += 1;
      const empty = contentOf(a, pose, examples) === '';
      const solid = FRAMED.includes(a.type) || a.type === 'circle';
      if (!solid && (!TEXTUAL.includes(a.type) || empty)) continue;
      if (pose.entered < 1) continue;
      const box = boxOf(a, pose, examples);
      const l = (box.l - cam.x) * cam.zoom + 540;
      const r = (box.r - cam.x) * cam.zoom + 540;
      const top = (box.t - cam.y) * cam.zoom + 960;
      const b = (box.b - cam.y) * cam.zoom + 960;
      // Moving through the edge is fine; staying cut is not.
      const later = boxOf(a, poseOf(a, frame + 12, words), examples);
      const still = Math.abs(later.l - box.l) + Math.abs(later.t - box.t) < 6;
      if (still && !cut.has(a.id)) {
        if (l < 10 || r > 1070 || top < 60) {
          cut.add(a.id);
          out.push(
            `peça ${a.id}: cortada na borda aos ${t.toFixed(1)} s (ocupa x ${Math.round(l)} a ${Math.round(r)}, topo ${Math.round(top)}); diminua "size", quebre a linha, reposicione ou afaste a câmera`,
          );
        } else if (b > FLOOR_Y) {
          cut.add(a.id);
          out.push(
            `peça ${a.id}: invade a legenda aos ${t.toFixed(1)} s (vai até y ${Math.round(b)}; o limite é ${FLOOR_Y})`,
          );
        }
      }
      if (still && !empty && TEXTUAL.includes(a.type)) seen.push({ a, box });
    }
    if (shown === 0) blank.push(t);
    for (let i = 0; i < seen.length; i++) {
      for (let j = i + 1; j < seen.length; j++) {
        const [p, q] = [seen[i], seen[j]];
        if (!p || !q || related(p.a, q.a)) continue;
        const key = `${p.a.id}+${q.a.id}`;
        if (piled.has(key)) continue;
        if (overlap(p.box, q.box) > 0.12 * Math.min(area(p.box), area(q.box))) {
          piled.add(key);
          out.push(`peças ${p.a.id} e ${q.a.id}: uma em cima da outra aos ${t.toFixed(1)} s`);
        }
      }
    }
  }
  if (blank.length) out.push(`tela vazia aos ${blank.map((t) => `${t.toFixed(1)} s`).join(', ')}`);

  out.push(...collisions({ board, words, examples }, brand, related, piled));
  out.push(...forgotten({ board, words, examples }));

  const events = eventTimes(board, words).filter((t) => t < brand);
  let last = 0;
  for (const t of [...events, brand]) {
    if (t - last > MAX_STILL) {
      out.push(`nada acontece entre ${last.toFixed(1)} s e ${t.toFixed(1)} s`);
    }
    last = Math.max(last, t);
  }
  return out;
}

interface Line {
  text: string;
  l: number;
  r: number;
  y: number;
  /** Width of one character. */
  step: number;
  size: number;
}

/** Where each line of monospaced text is drawn; its width is exact, unlike the title font. */
function monoLines(a: Actor, pose: Pose, box: Box, examples: readonly Example[]): Line[] {
  const boxed = a.type === 'code' || a.type === 'terminal';
  if (!boxed && !(a.type === 'text' && a.font === 'mono')) return [];
  const size = (a.size ?? SIZE[a.type]) * pose.scale;
  const step = size * 0.6;
  const lines = contentOf(a, pose, examples).split('\n');
  const inset = (a.type === 'terminal' ? 40 : 20) * pose.scale;
  const middle = pose.y + (a.type === 'terminal' ? 40 * pose.scale : 0);
  return lines.map((text, i) => {
    const w = text.length * step;
    const l = boxed ? box.l + inset : pose.x - w / 2;
    return {
      text,
      l,
      r: l + w,
      y: middle + (i - (lines.length - 1) / 2) * size * 1.35,
      step,
      size,
    };
  });
}

/** True when the outline crosses the letters instead of going around them. */
function ringCuts(ring: Box, line: Line): boolean {
  if (ring.r < line.l + 4 || ring.l > line.r - 4) return false;
  const reach = line.size * 0.35;
  if ([ring.t, ring.b].some((y) => Math.abs(y - line.y) < reach)) return true;
  if (ring.t > line.y || ring.b < line.y) return false;
  // Marking one word of the line is fine; an edge in the middle of a word is not.
  return [ring.l, ring.r].some((x) => {
    const at = (x - line.l) / line.step;
    const i = Math.floor(at);
    if (at < 0.15 || at > line.text.length - 0.15) return false;
    const inside = at - i > 0.15 && at - i < 0.85;
    const word = (n: number) => /[\p{L}\p{N}_]/u.test(line.text[n] ?? '');
    return inside ? word(i) : word(Math.round(at) - 1) && word(Math.round(at));
  });
}

/** True when the straight line of an arrow goes through the box (sampled, a few pixels apart). */
function crosses(arrow: Pose, box: Box): boolean {
  const [dx, dy] = [arrow.x2 - arrow.x, arrow.y2 - arrow.y];
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 6));
  for (let i = 0; i <= steps; i++) {
    const [x, y] = [arrow.x + (dx * i) / steps, arrow.y + (dy * i) / steps];
    if (x > box.l && x < box.r && y > box.t && y < box.b) return true;
  }
  return false;
}

/** The letters themselves, for what writes in its own center. */
function lettersOf(a: Actor, pose: Pose, text: string): Box | null {
  if (text === '' || !['text', 'circle', 'card'].includes(a.type)) return null;
  const size = (a.size ?? SIZE[a.type]) * pose.scale;
  const lines = text.split('\n');
  const w = Math.max(...lines.map((l) => l.length)) * size * 0.6;
  const h = (lines.length - 1) * size * 1.35 + size * 0.75;
  return { l: pose.x - w / 2, r: pose.x + w / 2, t: pose.y - h / 2, b: pose.y + h / 2 };
}

/** Shapes over text, outlines across letters and texts that share a place during a change. */
function collisions(
  { board, words, examples }: VideoInput,
  brand: number,
  related: (a: Actor, b: Actor) => boolean,
  piled: Set<string>,
): string[] {
  const out: string[] = [];
  const crossing = new Map<string, number>();
  const n = Math.round;
  const order = (a: Actor) => board.actors.indexOf(a);
  const report = (key: string, message: string) => {
    if (piled.has(key)) return;
    piled.add(key);
    out.push(message);
  };
  for (let frame = 0; frame < (brand - 0.2) * FPS; frame += 2) {
    const when = `${(frame / FPS).toFixed(1)} s`;
    const seen = board.actors.flatMap((a) => {
      const pose = poseOf(a, frame, words);
      const fade = a.enter === 'none' || a.enter === 'type' ? 1 : Math.min(1, pose.entered * 2.5);
      if (!pose.visible || pose.opacity * fade * (1 - pose.left) < 0.3) return [];
      const box = boxOf(a, pose, examples);
      const later = boxOf(a, poseOf(a, frame + 6, words), examples);
      const still = Math.abs(later.l - box.l) + Math.abs(later.t - box.t) < 6;
      const settled = still && pose.entered === 1 && pose.left === 0;
      return still ? [{ a, pose, box, settled, text: contentOf(a, pose, examples) }] : [];
    });
    const texts = seen.filter((s) => TEXTUAL.includes(s.a.type) && s.text !== '');
    for (const [i, p] of texts.entries()) {
      for (const q of texts.slice(i + 1)) {
        if ((p.settled && q.settled) || related(p.a, q.a)) continue;
        if (overlap(p.box, q.box) <= 0.12 * Math.min(area(p.box), area(q.box))) continue;
        const key = `${p.a.id}+${q.a.id}`;
        const frames = (crossing.get(key) ?? 0) + 2;
        crossing.set(key, frames);
        if (frames > MAX_CROSSING) {
          report(
            key,
            `peças ${p.a.id} e ${q.a.id}: aparecem uma sobre a outra na troca aos ${when}; tire a antiga antes ("until" mais cedo) ou entre com a nova depois`,
          );
        }
      }
    }
    for (const s of seen) {
      if (!s.settled) continue;
      if (s.a.type === 'circle') {
        const r = (s.box.r - s.box.l) / 2;
        for (const p of texts) {
          if (!p.settled || p.a.type !== 'text' || related(p.a, s.a)) continue;
          // The letters are shorter than the line they sit on.
          const trim = (p.box.b - p.box.t) * 0.2;
          const [t, b] = [p.box.t + trim, p.box.b - trim];
          const dx = Math.max(p.box.l - s.pose.x, 0, s.pose.x - p.box.r);
          const dy = Math.max(t - s.pose.y, 0, s.pose.y - b);
          const far = Math.hypot(
            Math.max(s.pose.x - p.box.l, p.box.r - s.pose.x),
            Math.max(s.pose.y - t, b - s.pose.y),
          );
          if (Math.hypot(dx, dy) > r - 10 || (far <= r && s.text === '')) continue;
          report(
            `${p.a.id}+${s.a.id}`,
            `peça ${p.a.id}: o texto (x ${n(p.box.l)} a ${n(p.box.r)}) encosta no círculo ${s.a.id} (x ${n(s.box.l)} a ${n(s.box.r)}) aos ${when}; afaste as peças, diminua uma delas ou, se for de propósito, use "on"`,
          );
        }
      }
      if (s.a.type === 'arrow') {
        for (const p of seen) {
          const letters = p.settled && !related(p.a, s.a) ? lettersOf(p.a, p.pose, p.text) : null;
          // A filled shape drawn later hides the arrow, so its text stays clean.
          const under = p.a.type !== 'text' && order(p.a) > order(s.a);
          if (!letters || under || !crosses(s.pose, letters)) continue;
          report(
            `${p.a.id}+${s.a.id}`,
            `peça ${s.a.id}: a seta passa por cima do texto de ${p.a.id} ("${p.text.slice(0, 20)}") aos ${when}; encurte ou desvie a seta, ou afaste a peça`,
          );
        }
      }
      if (s.a.type === 'ring') {
        for (const p of texts) {
          if (!p.settled) continue;
          const line = monoLines(p.a, p.pose, p.box, examples).find((l) => ringCuts(s.box, l));
          if (!line) continue;
          report(
            `${p.a.id}+${s.a.id}`,
            `peça ${s.a.id}: o contorno corta as letras de ${p.a.id} aos ${when}; "${line.text.slice(0, 40)}" ocupa x ${n(line.l)} a ${n(line.r)}, com centro em y ${n(line.y)}`,
          );
        }
      }
    }
  }
  return out;
}

/** Pieces left on screen, away from the action, while whole scenes go by. */
function forgotten({ board, words, examples }: VideoInput): string[] {
  const out: string[] = [];
  const shots = shotsOf(board, words).filter((s) => s.kind !== 'brand');
  const busy = board.actors.map((a) => ({
    a,
    times: eventTimes({ ...board, actors: [a] }, words),
  }));
  const boxAt = (a: Actor, t: number): Box | null => {
    const pose = poseOf(a, Math.round(t * FPS), words);
    return pose.visible && pose.left === 0 && pose.opacity >= 0.35
      ? boxOf(a, pose, examples)
      : null;
  };
  // A label, or the box around what moves, is still part of the scene.
  const near = (p: Box, q: Box) =>
    p.l - NEAR < q.r && q.l - NEAR < p.r && p.t - NEAR < q.b && q.t - NEAR < p.b;
  for (const a of board.actors) {
    if (!TEXTUAL.includes(a.type)) continue;
    let idle = 0;
    for (const s of shots) {
      const seen = boxAt(a, s.from + 0.1) !== null && boxAt(a, s.to - 0.1) !== null;
      const used = busy.some(({ a: b, times }) =>
        times.some((t) => {
          if (t < s.from || t >= s.to) return false;
          if (b === a || b.on === a.id) return true;
          const [mine, other] = [boxAt(a, t + 0.4), boxAt(b, t + 0.4)];
          return mine !== null && other !== null && near(mine, other);
        }),
      );
      idle = seen && !used ? idle + 1 : 0;
      if (idle === MAX_IDLE_SHOTS) {
        out.push(
          `peça ${a.id}: esquecida na tela, sem função por ${MAX_IDLE_SHOTS} cenas inteiras (até "${s.id}"); tire com "until" ou use-a`,
        );
        break;
      }
    }
  }
  return out;
}

/** Every moment something changes on screen, in order. A slow move counts until it ends. */
export function eventTimes(board: Board, words: readonly Word[]): number[] {
  const at: number[] = [];
  for (const a of board.actors) {
    if (a.from) at.push(secondsOf(a.from, words));
    if (a.until) at.push(secondsOf(a.until, words));
    for (const m of a.moves ?? []) {
      const t = secondsOf(m, words);
      at.push(t);
      for (let s = 1; s <= (m.dur ?? 0.5); s++) at.push(t + s);
    }
  }
  return at.sort((x, y) => x - y);
}

/** All the problems of an untrusted board, clipped to what one correction can handle. */
export function checkBoard(raw: unknown, words: readonly Word[], examples: readonly Example[]) {
  const shape = shapeProblems(raw, words, examples);
  const found =
    shape.length > 0
      ? shape
      : pictureProblems({ board: raw as Board, words: [...words], examples: [...examples] });
  return found.slice(0, MAX_REPORT);
}

export const TEXT_SIZES = SIZE;
