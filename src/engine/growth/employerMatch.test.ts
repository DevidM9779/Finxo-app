import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { cents } from '@/engine/money';
import { EmployerMatchSchema, type EmployerMatchTier } from '@/schemas/account';

import { employerMatch } from './employerMatch';

/** G4: 50% of contributions up to 6% of pay. */
const oneTier: EmployerMatchTier[] = [{ matchRateBps: 5_000, payShareBps: 600 }];
/** G5: 100% of the first 3% of pay, then 50% of the next 2%. */
const twoTiers: EmployerMatchTier[] = [
  { matchRateBps: 10_000, payShareBps: 300 },
  { matchRateBps: 5_000, payShareBps: 200 },
];

const match = (contribution: number, pay: number, tiers: readonly EmployerMatchTier[]) =>
  employerMatch(cents(contribution), cents(pay), tiers);

/** Rounds the exact non-negative ratio n / 10⁸ half away from zero, in BigInt. */
const roundExact = (numerator: bigint) =>
  Number((2n * numerator + 100_000_000n) / (2n * 100_000_000n));

/**
 * Independent reference: each tier covers the contributions between two fixed points of pay, so
 * its part is the overlap of [0, contribution] with that range.
 */
function referenceMatch(contribution: number, pay: number, tiers: EmployerMatchTier[]): number {
  const contributed = BigInt(contribution) * 10_000n;
  let numerator = 0n;
  tiers.forEach((tier, i) => {
    const shareBelow = tiers.slice(0, i).reduce((sum, t) => sum + t.payShareBps, 0);
    const from = BigInt(pay) * BigInt(shareBelow);
    const to = BigInt(pay) * BigInt(shareBelow + tier.payShareBps);
    const end = contributed < to ? contributed : to;
    if (end > from) {
      numerator += (end - from) * BigInt(tier.matchRateBps);
    }
  });
  return roundExact(numerator);
}

/** 1–3 tiers covering at most 100% of pay. */
const arbitraryTiers = fc
  .array(
    fc.record({
      matchRateBps: fc.integer({ min: 1, max: 20_000 }),
      payShareBps: fc.integer({ min: 1, max: 3_333 }),
    }),
    { minLength: 1, maxLength: 3 },
  )
  .filter((tiers) => EmployerMatchSchema.safeParse({ tiers }).success);
const arbitraryContribution = fc.integer({ min: 0, max: 1_000_000 });
const arbitraryPay = fc.integer({ min: 0, max: 10_000_000 });

describe('employerMatch', () => {
  // Reference: by hand (G4 and G5).
  it.each([
    [50_000, 15_000],
    [30_000, 15_000],
    [20_000, 10_000],
  ])('golden: one tier matches a contribution of %d with %d (AC-9, EC-4)', (amount, expected) => {
    expect(match(amount, 500_000, oneTier)).toBe(expected);
  });

  it.each([
    [10_000, 10_000],
    [20_000, 17_500],
    [25_000, 20_000],
    [40_000, 20_000],
  ])('golden: two tiers match a contribution of %d with %d (AC-10, EC-4)', (amount, expected) => {
    expect(match(amount, 500_000, twoTiers)).toBe(expected);
  });

  it('is 0 without a contribution, without pay or without tiers (EC-3)', () => {
    expect(match(0, 500_000, twoTiers)).toBe(0);
    expect(match(50_000, 0, twoTiers)).toBe(0);
    expect(match(50_000, 500_000, [])).toBe(0);
  });

  it('rounds an exact half cent up (EC-6)', () => {
    expect(match(1, 100, [{ matchRateBps: 5_000, payShareBps: 10_000 }])).toBe(1);
  });

  it('equals an independent exact calculation (property, AC-11)', () => {
    fc.assert(
      fc.property(
        arbitraryContribution,
        arbitraryPay,
        arbitraryTiers,
        (contribution, pay, tiers) => {
          expect(match(contribution, pay, tiers)).toBe(referenceMatch(contribution, pay, tiers));
        },
      ),
    );
  });

  it('never decreases with the contribution (property)', () => {
    fc.assert(
      fc.property(
        arbitraryContribution,
        fc.integer({ min: 0, max: 1_000_000 }),
        arbitraryPay,
        arbitraryTiers,
        (contribution, extra, pay, tiers) => {
          expect(match(contribution + extra, pay, tiers)).toBeGreaterThanOrEqual(
            match(contribution, pay, tiers),
          );
        },
      ),
    );
  });

  it('never decreases with pay when tier rates never rise (property)', () => {
    fc.assert(
      fc.property(
        arbitraryContribution,
        arbitraryPay,
        fc.integer({ min: 0, max: 10_000_000 }),
        arbitraryTiers.map((tiers) => tiers.toSorted((a, b) => b.matchRateBps - a.matchRateBps)),
        (contribution, pay, extra, tiers) => {
          expect(match(contribution, pay + extra, tiers)).toBeGreaterThanOrEqual(
            match(contribution, pay, tiers),
          );
        },
      ),
    );
  });

  it('can decrease with pay when a later tier has a higher rate', () => {
    // By hand: higher pay widens the 1% slice, so contributions leave the 200% slice.
    const risingRates = [
      { matchRateBps: 100, payShareBps: 5_000 },
      { matchRateBps: 20_000, payShareBps: 5_000 },
    ];
    expect(match(100_000, 100_000, risingRates)).toBe(100_500);
    expect(match(100_000, 200_000, risingRates)).toBe(1_000);
  });

  it('never exceeds the match on the full slices of pay (property, EC-4)', () => {
    fc.assert(
      fc.property(
        arbitraryContribution,
        arbitraryPay,
        arbitraryTiers,
        (contribution, pay, tiers) => {
          const fullSlices = tiers.reduce(
            (sum, t) => sum + BigInt(pay) * BigInt(t.payShareBps) * BigInt(t.matchRateBps),
            0n,
          );
          expect(match(contribution, pay, tiers)).toBeLessThanOrEqual(roundExact(fullSlices));
        },
      ),
    );
  });
});
