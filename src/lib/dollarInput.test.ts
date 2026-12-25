import { describe, expect, it } from 'vitest';

import { dollarInput } from '@/lib/dollarInput';

describe('dollarInput', () => {
  it.each([
    ['1,250', 125_000],
    ['1250.5', 125_050],
    ['0', 0],
    ['-5', -500],
  ])('reads "%s" as %d cents', (typed, amount) => {
    expect(dollarInput.parse(typed)).toBe(amount);
  });

  it.each([
    ['', 'Enter an amount (it can be 0).'],
    ['   ', 'Enter an amount (it can be 0).'],
    ['abc', 'Enter a dollar amount like 1,250 or 1250.50.'],
    ['1.005', 'Enter a dollar amount like 1,250 or 1250.50.'],
  ])('explains what is wrong with "%s"', (typed, message) => {
    const result = dollarInput.safeParse(typed);
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([message]);
  });
});
