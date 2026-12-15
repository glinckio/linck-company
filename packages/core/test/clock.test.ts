import { describe, expect, it } from 'vitest';
import { FixedStepClock } from '../src/simulation/clock/fixed-step-clock.ts';
import {
  formatSimClock,
  isSimSpeed,
  simCalendar,
  simMinuteToIso,
} from '../src/simulation/clock/sim-time.ts';

const START = '2027-01-04T08:00:00.000Z';

describe('FixedStepClock', () => {
  it('converts real time into whole steps and keeps the remainder', () => {
    const clock = new FixedStepClock({ msPerStepAt1x: 1000 });
    expect(clock.advance(400, 1, false)).toBe(0);
    expect(clock.alpha).toBeCloseTo(0.4);
    expect(clock.advance(700, 1, false)).toBe(1);
    expect(clock.alpha).toBeCloseTo(0.1);
  });

  it('has no drift over many small frames', () => {
    const clock = new FixedStepClock({ msPerStepAt1x: 1000 });
    let steps = 0;
    for (let i = 0; i < 6000; i++) steps += clock.advance(1000 / 60, 1, false);
    // Float rounding may defer the last step by an epsilon; total elapsed time must match.
    expect(steps + clock.alpha).toBeCloseTo(100, 6);
    expect(steps).toBeGreaterThanOrEqual(99);
  });

  it('multiplies by speed', () => {
    const clock = new FixedStepClock({ msPerStepAt1x: 1000 });
    expect(clock.advance(1000, 4, false)).toBe(4);
    expect(clock.advance(1000, 8, false)).toBe(8);
  });

  it('produces nothing while paused and does not accumulate', () => {
    const clock = new FixedStepClock({ msPerStepAt1x: 1000 });
    expect(clock.advance(5000, 1, true)).toBe(0);
    expect(clock.advance(500, 1, false)).toBe(0);
  });

  it('ignores zero, negative and NaN deltas', () => {
    const clock = new FixedStepClock();
    expect(clock.advance(0, 1, false)).toBe(0);
    expect(clock.advance(-50, 1, false)).toBe(0);
    expect(clock.advance(Number.NaN, 1, false)).toBe(0);
  });

  it('caps steps per advance and drops the backlog', () => {
    const clock = new FixedStepClock({ msPerStepAt1x: 1000, maxStepsPerAdvance: 10 });
    expect(clock.advance(60_000, 1, false)).toBe(10);
    expect(clock.alpha).toBe(0);
  });

  it('reset clears the accumulator', () => {
    const clock = new FixedStepClock({ msPerStepAt1x: 1000 });
    clock.advance(900, 1, false);
    clock.reset();
    expect(clock.alpha).toBe(0);
  });

  it('rejects invalid options', () => {
    expect(() => new FixedStepClock({ msPerStepAt1x: 0 })).toThrow(RangeError);
    expect(() => new FixedStepClock({ maxStepsPerAdvance: 0 })).toThrow(RangeError);
  });
});

describe('sim time', () => {
  it('converts minutes into ISO virtual time', () => {
    expect(simMinuteToIso(START, 0)).toBe(START);
    expect(simMinuteToIso(START, 90)).toBe('2027-01-04T09:30:00.000Z');
  });

  it('computes calendar fields across day boundaries', () => {
    expect(simCalendar(START, 0)).toEqual({ day: 0, hour: 8, minute: 0, weekday: 1 });
    expect(simCalendar(START, 16 * 60 + 5)).toEqual({ day: 1, hour: 0, minute: 5, weekday: 2 });
  });

  it('formats a display clock', () => {
    expect(formatSimClock(START, 75)).toBe('Dia 1 · 09:15');
  });

  it('validates speeds and start date', () => {
    expect(isSimSpeed(4)).toBe(true);
    expect(isSimSpeed(3)).toBe(false);
    expect(() => simMinuteToIso('not a date', 0)).toThrow(RangeError);
  });
});
