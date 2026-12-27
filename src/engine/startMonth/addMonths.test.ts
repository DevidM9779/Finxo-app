import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { addMonths } from '@/engine/startMonth/addMonths';
import { monthsBetween } from '@/engine/startMonth/monthsBetween';

describe('addMonths', () => {
  // Golden: calendar arithmetic, from plan.md "Months" (also computed with Python).
  it.each([
    [0, '2026-12'],
    [1, '2027-01'],
    [11, '2027-11'],
    [233, '2046-05'],
    [359, '2056-11'],
    [599, '2076-11'],
  ])('%i months after December 2026 is %s', (months, expected) => {
    expect(addMonths('2026-12', months)).toBe(expected);
  });

  it('is undone by monthsBetween', () => {
    const month = fc
      .tuple(fc.integer({ min: 2000, max: 2099 }), fc.integer({ min: 1, max: 12 }))
      .map(([y, m]) => `${String(y)}-${String(m).padStart(2, '0')}`);
    fc.assert(
      fc.property(month, fc.integer({ min: 0, max: 1_200 }), (start, months) => {
        const result = addMonths(start, months);
        expect(result).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/);
        expect(monthsBetween(start, result)).toBe(months);
      }),
    );
  });
});
