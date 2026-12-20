import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { roundCents } from '@/engine/money';

import { ratioForRounding } from './ratioForRounding';

const MAX_QUOTIENT = 2n ** 51n - 1n;

/** Independent reference: n / d rounded half away from zero, in BigInt (ADR 0015). */
function roundHalfAwayExact(numerator: bigint, denominator: bigint): bigint {
  const quotient = numerator / denominator;
  return 2n * (numerator % denominator) >= denominator ? quotient + 1n : quotient;
}

/** n ∈ [0, 2⁶⁰) and d ∈ [1, 2⁴⁰), constrained so that the quotient n / d is below 2⁵¹. */
const arbitraryRatio = fc.bigInt({ min: 1n, max: 2n ** 40n - 1n }).chain((denominator) => {
  const limit = 2n ** 60n < 2n ** 51n * denominator ? 2n ** 60n : 2n ** 51n * denominator;
  return fc.tuple(fc.bigInt({ min: 0n, max: limit - 1n }), fc.constant(denominator));
});

describe('ratioForRounding', () => {
  it('lets roundCents round the exact ratio half away from zero (property)', () => {
    fc.assert(
      fc.property(arbitraryRatio, ([numerator, denominator]) => {
        expect(roundCents(ratioForRounding(numerator, denominator))).toBe(
          Number(roundHalfAwayExact(numerator, denominator)),
        );
      }),
    );
  });

  it('rounds every exact tie up (property, EC-4)', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: MAX_QUOTIENT }),
        fc.bigInt({ min: 1n, max: 2n ** 39n }),
        (quotient, half) => {
          const denominator = 2n * half;
          const tie = quotient * denominator + half; // exactly quotient + 0.5
          expect(roundCents(ratioForRounding(tie, denominator))).toBe(Number(quotient + 1n));
        },
      ),
    );
  });

  it.each([
    ['the G14 interest tie, 1.5 → 2 (EC-4)', 180_000n, 120_000n, 2],
    ['the G1 Period 0 interest, exact', 12_000_000_000n, 120_000n, 100_000],
    ['ADR 0015: 2.5 → 3', 5n, 2n, 3],
    ['ADR 0015: 2.4999 → 2', 24_999n, 10_000n, 2],
    ['zero', 0n, 7n, 0],
    ['the largest allowed quotient', MAX_QUOTIENT, 1n, Number(MAX_QUOTIENT)],
  ])('golden: %s', (_label, numerator, denominator, expected) => {
    expect(roundCents(ratioForRounding(numerator, denominator))).toBe(expected);
  });

  it.each([
    ['a zero denominator', 1n, 0n],
    ['a negative denominator', 1n, -1n],
    ['a negative numerator', -1n, 1n],
    ['a quotient above 2⁵¹ − 1 (EC-11)', MAX_QUOTIENT + 1n, 1n],
  ])('throws a RangeError for %s', (_label, numerator, denominator) => {
    expect(() => ratioForRounding(numerator, denominator)).toThrow(RangeError);
  });
});
