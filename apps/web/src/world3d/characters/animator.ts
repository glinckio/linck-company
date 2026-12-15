import {
  type AnimationAction,
  type AnimationClip,
  AnimationMixer,
  LoopOnce,
  LoopRepeat,
  type Object3D,
} from 'three';
import { type ClipName, clipPlan, type VisualState } from './visual-state.ts';

const FADE_SECONDS = 0.25;

/**
 * Thin state machine over an AnimationMixer: one visual state at a time, cross-fades
 * between clips, optional one-shot intro (sitting down) before the loop.
 */
export class Animator {
  readonly mixer: AnimationMixer;
  private readonly actions = new Map<string, AnimationAction>();
  private current: AnimationAction | null = null;
  private queued: ClipName | null = null;
  private visual: VisualState | null = null;
  /** True while a one-shot (intro or stand-up) is playing; it follows the sim speed. */
  transitioning = false;

  private readonly phase: number;
  private readonly formalWalk: boolean;

  constructor(root: Object3D, clips: readonly AnimationClip[], phase = 0, formalWalk = false) {
    this.phase = phase;
    this.formalWalk = formalWalk;
    this.mixer = new AnimationMixer(root);
    for (const clip of clips) this.actions.set(clip.name, this.mixer.clipAction(clip));
    this.mixer.addEventListener('finished', (e) => {
      if (e.action !== this.current) return;
      this.transitioning = false;
      if (this.queued) {
        const next = this.queued;
        this.queued = null;
        this.play(next, false);
      }
    });
  }

  get state(): VisualState | null {
    return this.visual;
  }

  setState(next: VisualState): void {
    if (next === this.visual) return;
    const plan = clipPlan(this.visual, next, this.formalWalk);
    this.visual = next;
    if (plan.intro) {
      this.queued = plan.loop;
      this.play(plan.intro, true);
    } else {
      this.queued = null;
      this.play(plan.loop, plan.holdLast);
    }
  }

  update(seconds: number): void {
    this.mixer.update(seconds);
  }

  /**
   * Stops playback. Deliberately does not `uncacheRoot`: React StrictMode re-runs effects
   * on the same memoized instance, and an uncached mixer crashes on the next play().
   * The mixer is garbage-collected with the character.
   */
  dispose(): void {
    this.mixer.stopAllAction();
    this.current = null;
    this.visual = null;
    this.queued = null;
  }

  private play(name: ClipName, once: boolean): void {
    const next = this.actions.get(name);
    if (!next) return;
    this.transitioning = once;
    if (next === this.current && !once) return;
    next.reset();
    next.setLoop(once ? LoopOnce : LoopRepeat, Number.POSITIVE_INFINITY);
    next.clampWhenFinished = once;
    // Desynchronize loops between characters so the office does not breathe in unison.
    if (!once) next.time = (this.phase * next.getClip().duration) % next.getClip().duration;
    next.play();
    if (this.current && this.current !== next) this.current.crossFadeTo(next, FADE_SECONDS, false);
    this.current = next;
  }
}
