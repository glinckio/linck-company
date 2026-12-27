import { describe, expect, it } from 'vitest';
import { problems } from '../src/lib/storyboard.ts';
import { FACTS } from '../src/videos/sort/facts.ts';
import { DURATION, SHOTS } from '../src/videos/sort/storyboard.ts';

describe('.sort() short', () => {
  it('passes the storyboard gate', () => {
    expect(problems(SHOTS, DURATION)).toEqual([]);
  });

  it('shows what JavaScript really does', () => {
    const nums: number[] = [...FACTS.input];
    // No comparator on purpose: the default order is the subject.
    const byDefault = [...nums].sort();
    expect(byDefault).toEqual(FACTS.defaultSort);
    expect('10' < '3').toBe(true);

    const copy = nums.toSorted((a, b) => a - b);
    expect(copy).toEqual(FACTS.numericSort);
    expect(nums).toEqual(FACTS.input); // toSorted keeps the original
    nums.sort((a, b) => a - b);
    expect(nums).toEqual(FACTS.numericSort); // sort changes it
    expect(FACTS.firstDifference).toBe(9);
  });
});
