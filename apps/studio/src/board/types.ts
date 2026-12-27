import type { ShotKind } from '../lib/storyboard.ts';
import type { Word } from '../lib/words.ts';

/**
 * A video as data (ADR-0025, stage 3). The agent describes actors and what they do on each
 * spoken word; this library draws them. No agent-written code ever reaches the renderer.
 */
export const COLORS = [
  'lime',
  'red',
  'blue',
  'purple',
  'orange',
  'white',
  'gray',
  'dark',
  'paper',
] as const;
export type ColorName = (typeof COLORS)[number];

export const EASES = ['out', 'in', 'inOut', 'over', 'drop', 'linear'] as const;
export type EaseName = (typeof EASES)[number];

export const ENTERS = ['pop', 'rise', 'fall', 'left', 'right', 'fade', 'type', 'none'] as const;
export type EnterName = (typeof ENTERS)[number];

export const ACTOR_TYPES = [
  'text',
  'code',
  'terminal',
  'block',
  'card',
  'circle',
  'ring',
  'arrow',
  'icon',
  'browser',
] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

export const ICONS = [
  'check',
  'cross',
  'user',
  'server',
  'database',
  'file',
  'clock',
  'lock',
  'bolt',
  'phone',
] as const;
export type IconName = (typeof ICONS)[number];

export const SOUNDS = [
  'tick',
  'whoosh',
  'thud',
  'paper',
  'wrong',
  'note1',
  'note2',
  'note3',
] as const;
export type SoundName = (typeof SOUNDS)[number];

/** A moment: the start of word number `at`, plus `delay` seconds. */
export interface Moment {
  at: number;
  delay?: number;
}

/** What a move can change. Numbers glide, colors mix, text switches. */
export interface Animated {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  /** Arrow tip. */
  x2?: number;
  y2?: number;
  scale?: number;
  rotate?: number;
  opacity?: number;
  color?: ColorName;
  text?: string;
  /** Highlighted line of a code block, 1-based; 0 lights them all. */
  line?: number;
}

export interface BoardMove extends Moment, Animated {
  dur?: number;
  ease?: EaseName;
}

export interface Actor extends Animated {
  id: string;
  type: ActorType;
  x: number;
  y: number;
  /** When it appears; without it, it is there from the first frame. */
  from?: Moment;
  until?: Moment;
  enter?: EnterName;
  /** Font size. */
  size?: number;
  font?: 'title' | 'mono' | 'serif';
  icon?: IconName;
  /** Code and terminal: the executed example whose code or real output is shown. */
  example?: string;
  /** Sits on purpose over this other actor (no overlap warning between them). */
  on?: string;
  moves?: BoardMove[];
}

export interface BoardShot {
  id: string;
  kind: ShotKind;
  /** First word of the shot. The first shot starts at 0. */
  at: number;
  teaches: string;
  moves: string;
  /** Light page instead of the dark backdrop. */
  paper?: boolean;
}

export interface CameraMove extends Moment {
  x?: number;
  y?: number;
  zoom?: number;
  dur?: number;
}

export interface Board {
  shots: BoardShot[];
  actors: Actor[];
  camera?: CameraMove[];
  sounds?: Array<Moment & { name: SoundName }>;
  /** Word where the channel's closing takes over the screen. */
  brandAt: number;
  thumbnail: { at: number; text: string };
}

/** Code that really ran, and what it printed. */
export interface Example {
  id: string;
  code: string;
  output: string;
}

export interface VideoInput {
  board: Board;
  words: Word[];
  examples: Example[];
}
