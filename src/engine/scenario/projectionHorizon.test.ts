import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { projectionHorizon } from '@/engine/scenario/projectionHorizon';
import { addMonths } from '@/engine/startMonth/addMonths';

describe('projectionHorizon (AC-1)', () => {
  // Golden: the table of AC-1. Calendar arithmetic, also computed with Python.
  it.each([
    ['2026-12', 1986, 67, 325, '2053-12'],
    ['2026-01', 1986, 67, 336, '2053-12'],
    ['2026-12', 1959, 67, 1, '2026-12'],
    ['2026-12', 2008, 67, 589, '2075-12'],
    ['2026-12', 2009, 67, 600, '2076-11'],
  ])('from %s, born %i, to age %i: %i Periods', (start, birthYear, age, periods, last) => {
    const horizon = projectionHorizon(start, birthYear, age);
    expect(horizon).toBe(periods);
    expect(addMonths(start, periods - 1)).toBe(last);
  });

  it('is null when the target year has passed (EC-1)', () => {
    expect(projectionHorizon('2026-12', 1958, 67)).toBeNull();
    expect(projectionHorizon('2026-01', 1958, 67)).toBeNull();
  });

  it('ends in December of birth year + target age, or is capped or null', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2000, max: 2099 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1900, max: 2099 }),
        fc.integer({ min: 18, max: 100 }),
        (year, month, birthYear, targetAge) => {
          const start = `${String(year)}-${String(month).padStart(2, '0')}`;
          const horizon = projectionHorizon(start, birthYear, targetAge);
          if (horizon === null) {
            expect(birthYear + targetAge).toBeLessThan(year);
            return;
          }
          expect(horizon).toBeGreaterThanOrEqual(1);
          expect(horizon).toBeLessThanOrEqual(600);
          const last = addMonths(start, horizon - 1);
          if (horizon < 600) {
            expect(last).toBe(`${String(birthYear + targetAge)}-12`);
          } else {
            expect(last <= `${String(birthYear + targetAge)}-12`).toBe(true);
          }
        },
      ),
    );
  });
});
