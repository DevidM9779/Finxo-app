import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { monthsBetween } from './monthsBetween';

/** Every month a StartMonth can be, as a count of months since 2000-01. */
const arbitraryMonthIndex = fc.integer({ min: 0, max: 1_199 });
const monthAt = (index: number) =>
  `${String(2000 + Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`;

describe('monthsBetween', () => {
  it.each([
    ['2026-12', '2027-03', 3],
    ['2026-12', '2026-12', 0],
    ['2026-12', '2026-10', -2],
    ['2026-12', '2027-12', 12],
    ['2000-01', '2099-12', 1_199],
  ])('from %s to %s is %d', (from, to, months) => {
    expect(monthsBetween(from, to)).toBe(months);
  });

  it('counts the months that lead from one to the other, and back', () => {
    fc.assert(
      fc.property(arbitraryMonthIndex, arbitraryMonthIndex, (a, b) => {
        const months = monthsBetween(monthAt(a), monthAt(b));
        expect(monthAt(a + months)).toBe(monthAt(b));
        // `0 -` instead of a minus sign, because -0 isn't 0 for `toBe`.
        expect(monthsBetween(monthAt(b), monthAt(a))).toBe(0 - months);
      }),
    );
  });
});
