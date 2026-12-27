import type { AvatarRenderer, ConversationState, MouthPose } from '../types.ts';

export interface RendererClock {
  set(fn: () => void, ms: number): unknown;
  clear(id: unknown): void;
  random(): number;
}

const browserClock: RendererClock = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (id) => clearTimeout(id as number),
  random: Math.random,
};

/**
 * Animates the layered SVG avatar (ADR-0020) through data attributes and one class:
 * `data-state`, `data-mouth` and `av-blink`. Blinks and mouth flaps are plain timers;
 * nothing here calls an AI. While speaking, the mouth alternates poses at a speech-like
 * pace and opens wider right after a word boundary (browser TTS gives no audio to analyze).
 */
export class SvgAvatarRenderer implements AvatarRenderer {
  private readonly root: Element;
  private readonly clock: RendererClock;
  private readonly reducedMotion: boolean;
  private state: ConversationState = 'idle';
  private blinkTimer: unknown = null;
  private mouthTimer: unknown = null;
  private boost = 0;
  /** When the last real loudness arrived (ms); while fresh, it drives the mouth. */
  private levelAt = -Infinity;
  private now = 0;
  private disposed = false;

  constructor(root: Element, opts: { clock?: RendererClock; reducedMotion?: boolean } = {}) {
    this.root = root;
    this.clock = opts.clock ?? browserClock;
    this.reducedMotion = opts.reducedMotion ?? false;
    this.root.setAttribute('data-state', 'idle');
    this.setMouthPose('closed');
    this.scheduleBlink();
  }

  setState(state: ConversationState): void {
    if (this.disposed) return;
    this.state = state;
    // "interrupted" and "error" look neutral; the window explains what happened.
    const shown = state === 'interrupted' || state === 'error' ? 'idle' : state;
    this.root.setAttribute('data-state', shown);
    if (state === 'speaking') this.startMouth();
    else this.stopMouth();
  }

  setMouthPose(pose: MouthPose): void {
    this.root.setAttribute('data-mouth', pose);
  }

  pulse(): void {
    this.boost = 2;
  }

  setLevel(level: number): void {
    if (this.disposed || this.state !== 'speaking') return;
    this.levelAt = this.now;
    const pose: MouthPose = level < 0.05 ? 'closed' : level < 0.16 ? 'small' : 'open';
    if (this.root.getAttribute?.('data-mouth') !== pose) this.setMouthPose(pose);
  }

  dispose(): void {
    this.disposed = true;
    this.stopMouth();
    if (this.blinkTimer !== null) this.clock.clear(this.blinkTimer);
    this.blinkTimer = null;
    this.root.classList.remove('av-blink');
  }

  private scheduleBlink(): void {
    if (this.disposed) return;
    // Natural rhythm: every 2.5–6 s, sometimes a double blink.
    const wait = 2500 + this.clock.random() * 3500;
    this.blinkTimer = this.clock.set(() => {
      this.blink(this.clock.random() < 0.15);
    }, wait);
  }

  private blink(double: boolean): void {
    if (this.disposed) return;
    this.root.classList.add('av-blink');
    this.blinkTimer = this.clock.set(() => {
      this.root.classList.remove('av-blink');
      if (double) {
        this.blinkTimer = this.clock.set(() => this.blink(false), 160);
      } else this.scheduleBlink();
    }, 130);
  }

  private startMouth(): void {
    if (this.mouthTimer !== null) return;
    const tick = () => {
      if (this.disposed || this.state !== 'speaking') return;
      const r = this.clock.random();
      const step = (this.reducedMotion ? 160 : 95) + r * 60;
      this.now += step;
      // Real loudness is arriving: it moves the mouth, the timer only waits.
      if (this.now - this.levelAt < 400) {
        this.mouthTimer = this.clock.set(tick, step);
        return;
      }
      let pose: MouthPose;
      if (this.boost > 0) {
        pose = r < 0.6 ? 'open' : 'small';
        this.boost -= 1;
      } else pose = r < 0.3 ? 'closed' : r < 0.75 ? 'small' : 'open';
      this.setMouthPose(pose);
      this.mouthTimer = this.clock.set(tick, step);
    };
    tick();
  }

  private stopMouth(): void {
    if (this.mouthTimer !== null) this.clock.clear(this.mouthTimer);
    this.mouthTimer = null;
    this.boost = 0;
    this.levelAt = -Infinity;
    this.setMouthPose('closed');
  }
}
