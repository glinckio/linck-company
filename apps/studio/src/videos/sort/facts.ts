/** What the picture claims JavaScript does. `test/sort.test.ts` runs the real thing. */
export const FACTS = {
  input: [10, 1, 3],
  defaultSort: [1, 10, 3],
  numericSort: [1, 3, 10],
  firstDifference: 10 - 1,
} as const;
