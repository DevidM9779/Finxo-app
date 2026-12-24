import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { nearestRankBand } from './percentile';

/** 1, 2, … count, in descending order: the Band must not depend on the input order. */
const descendingFrom = (count: number) => Float64Array.from({ length: count }, (_, i) => count - i);

const arbitraryBalances = fc.array(fc.integer({ min: 0, max: 1_000_000_000_000 }), {
  minLength: 1,
  maxLength: 200,
});

describe('nearestRankBand', () => {
  // Reference: the ceil(p × N / 100)-th smallest value, by hand (AC-12).
  it.each([
    [1_000, { p10: 100, p50: 500, p90: 900 }],
    [101, { p10: 11, p50: 51, p90: 91 }],
    [1, { p10: 1, p50: 1, p90: 1 }],
  ])('golden: the Band of 1 to %d (AC-12)', (count, expected) => {
    expect(nearestRankBand(descendingFrom(count))).toEqual(expected);
  });

  it('sorts by value, not as text', () => {
    expect(nearestRankBand(Float64Array.of(9, 10, 100, 1_000, 2))).toEqual({
      p10: 2,
      p50: 10,
      p90: 1_000,
    });
  });

  it('is ordered and only contains input values (property, AC-14)', () => {
    fc.assert(
      fc.property(arbitraryBalances, (balances) => {
        const { p10, p50, p90 } = nearestRankBand(Float64Array.from(balances));
        expect(p10).toBeLessThanOrEqual(p50);
        expect(p50).toBeLessThanOrEqual(p90);
        for (const value of [p10, p50, p90]) {
          expect(balances).toContain(value);
        }
      }),
    );
  });

  it('does not depend on the input order and does not change the input (property)', () => {
    const arbitraryShuffle = arbitraryBalances.chain((balances) =>
      fc.tuple(
        fc.constant(balances),
        fc.shuffledSubarray(balances, { minLength: balances.length, maxLength: balances.length }),
      ),
    );
    fc.assert(
      fc.property(arbitraryShuffle, ([balances, shuffled]) => {
        const values = Float64Array.from(shuffled);
        expect(nearestRankBand(values)).toEqual(nearestRankBand(Float64Array.from(balances)));
        expect(Array.from(values)).toEqual(shuffled);
      }),
    );
  });

  it('throws a RangeError without values', () => {
    expect(() => nearestRankBand(new Float64Array(0))).toThrow(RangeError);
  });
});
