import { type Ease, ease, follow, type Move, mixColor } from '../lib/motion.ts';
import { INK } from '../lib/theme-colors.ts';
import type { Word } from '../lib/words.ts';
import type { Actor, Animated, Board, ColorName, Example, Moment } from './types.ts';

export const FPS = 30;
/** The closing stays a moment after the last word. */
export const TAIL_SECONDS = 1.3;

export const PAINT: Readonly<Record<ColorName, string>> = {
  lime: INK.lime,
  red: INK.red,
  blue: INK.func,
  purple: INK.keyword,
  orange: INK.number,
  white: INK.text,
  gray: '#4a5c50',
  dark: '#141d18',
  paper: INK.paper,
};

export const durationOf = (words: readonly Word[]) => (words.at(-1)?.end ?? 0) + TAIL_SECONDS;
export const framesOf = (words: readonly Word[]) =>
  Math.max(1, Math.round(durationOf(words) * FPS));

/** Seconds of a moment. */
export const secondsOf = (m: Moment, words: readonly Word[]) =>
  Math.max(0, (words[m.at]?.start ?? 0) + (m.delay ?? 0));
export const frameOf = (m: Moment, words: readonly Word[]) => Math.round(secondsOf(m, words) * FPS);

/** Frame of the cover: a little after the chosen word, inside the video. */
export const thumbFrame = (board: Board, words: readonly Word[]) =>
  Math.min(framesOf(words) - 1, frameOf({ at: board.thumbnail.at, delay: 0.35 }, words));

const NUMERIC = ['x', 'y', 'w', 'h', 'x2', 'y2', 'scale', 'rotate', 'opacity', 'line'] as const;
type Numeric = (typeof NUMERIC)[number];

export interface Pose extends Record<Numeric, number> {
  color: string;
  text: string;
  /** Frame of the last text switch, or -1. */
  textAt: number;
  /** 0..1 of the entrance and of the exit. */
  entered: number;
  left: number;
  visible: boolean;
}

export const ENTER_FRAMES = 12;
const EXIT_FRAMES = 9;

/** Characters per second of a typed text. */
export const TYPE_SPEED = 26;

export const SIZE: Readonly<Record<Actor['type'], number>> = {
  text: 90,
  code: 54,
  terminal: 46,
  block: 100,
  card: 72,
  circle: 72,
  ring: 0,
  arrow: 0,
  icon: 0,
  browser: 44,
};

const DEFAULTS: Record<Numeric, number> = {
  x: 540,
  y: 700,
  w: 0,
  h: 0,
  x2: 540,
  y2: 700,
  scale: 1,
  rotate: 0,
  opacity: 1,
  line: 0,
};

/** Moves in time order: the agent may list them in any order. */
const ordered = (a: Actor, words: readonly Word[]) =>
  (a.moves ?? []).map((m) => ({ ...m, f: frameOf(m, words) })).sort((p, q) => p.f - q.f);

/** Where an actor is and how it looks at `frame`. Pure: the validator uses it too. */
export function poseOf(a: Actor, frame: number, words: readonly Word[]): Pose {
  const moves = ordered(a, words);
  const pose = { ...DEFAULTS } as Pose;
  for (const key of NUMERIC) {
    const steps: Move[] = moves
      .filter((m) => m[key] !== undefined)
      .map((m) => ({
        at: m.f,
        to: m[key] as number,
        dur: Math.round((m.dur ?? 0.5) * FPS),
        ease: ease[m.ease ?? 'inOut'] as Ease,
      }));
    pose[key] = follow(frame, (a as Animated)[key] ?? DEFAULTS[key], steps);
  }
  const first = a.color ?? 'white';
  let color = PAINT[first];
  let text = a.text ?? '';
  let textAt = -1;
  for (const m of moves) {
    if (frame < m.f) break;
    if (m.color) color = mixColor(color, PAINT[m.color], Math.min(1, (frame - m.f) / 8));
    if (m.text !== undefined) {
      text = m.text;
      textAt = m.f;
    }
  }
  const from = a.from ? frameOf(a.from, words) : -1000;
  const until = a.until ? frameOf(a.until, words) : Number.POSITIVE_INFINITY;
  pose.color = color;
  pose.text = text;
  pose.textAt = textAt;
  pose.entered =
    a.enter === 'none' ? (frame >= from ? 1 : 0) : clamp((frame - from) / ENTER_FRAMES);
  pose.left = clamp((frame - until) / EXIT_FRAMES);
  pose.visible = frame >= from && pose.left < 1 && pose.opacity > 0.02;
  return pose;
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** The text an actor really shows. A terminal can only show what the example printed. */
export function contentOf(a: Actor, pose: Pose, examples: readonly Example[]): string {
  const ex = a.example ? examples.find((e) => e.id === a.example) : undefined;
  if (a.type === 'terminal') return (ex?.output ?? '').trimEnd();
  if (a.type === 'code' && ex && !pose.text) return ex.code.trimEnd();
  return pose.text;
}

export interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** Estimated screen box of what an actor draws (mono is 0.6 em wide, Poppins 800 about 0.62). */
export function boxOf(a: Actor, pose: Pose, examples: readonly Example[]): Box {
  const size = a.size ?? SIZE[a.type];
  const lines = contentOf(a, pose, examples).split('\n');
  const chars = Math.max(0, ...lines.map((l) => l.length));
  const em = (a.font ?? (a.type === 'text' ? 'title' : 'mono')) === 'title' ? 0.62 : 0.6;
  let w = chars * size * em;
  let h = lines.length * size * 1.35;
  if (a.type === 'terminal') {
    w = Math.max(pose.w, w + 80);
    h += 130;
  } else if (a.type === 'code') {
    w += 40;
    h += 20;
  } else if (a.type === 'block') {
    // Stands on y; the label floats above it.
    const bw = pose.w || 190;
    const top = pose.y - pose.h - (lines[0] ? size * 1.3 : 0);
    const half = (Math.max(bw, w) / 2) * pose.scale;
    return { l: pose.x - half, r: pose.x + half + 34, t: top, b: pose.y };
  } else if (a.type === 'arrow') {
    return {
      l: Math.min(pose.x, pose.x2),
      r: Math.max(pose.x, pose.x2),
      t: Math.min(pose.y, pose.y2),
      b: Math.max(pose.y, pose.y2),
    };
  } else if (a.type !== 'text') {
    const fallback = a.type === 'icon' || a.type === 'circle' ? 160 : 260;
    w = Math.max(pose.w || fallback, a.type === 'card' ? w + 30 : 0);
    h = pose.h || (a.type === 'icon' || a.type === 'circle' ? w : 180);
  }
  const s = pose.scale;
  return {
    l: pose.x - (w / 2) * s,
    r: pose.x + (w / 2) * s,
    t: pose.y - (h / 2) * s,
    b: pose.y + (h / 2) * s,
  };
}

export interface CameraPose {
  x: number;
  y: number;
  zoom: number;
}

export function cameraAt(board: Board, frame: number, words: readonly Word[]): CameraPose {
  const moves = (board.camera ?? [])
    .map((m) => ({ ...m, f: frameOf(m, words) }))
    .sort((a, b) => a.f - b.f);
  const track = (key: 'x' | 'y' | 'zoom', initial: number) =>
    follow(
      frame,
      initial,
      moves
        .filter((m) => m[key] !== undefined)
        .map((m) => ({
          at: m.f,
          to: m[key] as number,
          dur: Math.round((m.dur ?? 0.8) * FPS),
          ease: ease.inOut,
        })),
    );
  return { x: track('x', 540), y: track('y', 960), zoom: track('zoom', 1) };
}
