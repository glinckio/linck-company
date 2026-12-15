import type { SimSpeed } from './sim-time.ts';

export interface FixedStepClockOptions {
  /** Real milliseconds per virtual minute at speed 1×. */
  msPerStepAt1x: number;
  /**
   * Upper bound of steps produced by a single `advance` call. Prevents a "spiral of death"
   * when the tab was in background and the host reports a huge delta.
   */
  maxStepsPerAdvance: number;
}

export const DEFAULT_CLOCK_OPTIONS: FixedStepClockOptions = {
  msPerStepAt1x: 1000,
  maxStepsPerAdvance: 60,
};

/**
 * Converts real elapsed time into a whole number of fixed simulation steps.
 * Transient (not part of the snapshot): only the accumulated remainder lives here.
 * Simulation logic never sees real time — only discrete steps — which keeps it
 * independent from the render frame rate.
 */
export class FixedStepClock {
  private accumulatorMs = 0;
  readonly options: FixedStepClockOptions;

  constructor(options: Partial<FixedStepClockOptions> = {}) {
    this.options = { ...DEFAULT_CLOCK_OPTIONS, ...options };
    if (this.options.msPerStepAt1x <= 0) throw new RangeError('msPerStepAt1x must be > 0');
    if (this.options.maxStepsPerAdvance < 1)
      throw new RangeError('maxStepsPerAdvance must be >= 1');
  }

  /** Returns how many steps should run now. */
  advance(realDeltaMs: number, speed: SimSpeed, paused: boolean): number {
    if (paused || !(realDeltaMs > 0)) return 0;
    this.accumulatorMs += realDeltaMs * speed;
    const msPerStep = this.options.msPerStepAt1x;
    let steps = Math.floor(this.accumulatorMs / msPerStep);
    if (steps > this.options.maxStepsPerAdvance) {
      steps = this.options.maxStepsPerAdvance;
      this.accumulatorMs = 0; // drop the backlog instead of catching up forever
    } else {
      this.accumulatorMs -= steps * msPerStep;
    }
    return steps;
  }

  /** Progress (0..1) towards the next step. Renderers may use it to interpolate. */
  get alpha(): number {
    return this.accumulatorMs / this.options.msPerStepAt1x;
  }

  reset(): void {
    this.accumulatorMs = 0;
  }
}
