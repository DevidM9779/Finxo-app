import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { Allocation } from '@/schemas/account';
import type { HistoricalYear } from '@/schemas/returns';

import { monthlyGrowthFactor } from './monthlyGrowthFactor';

const allStocks: Allocation = { stocksBps: 10_000, bondsBps: 0, cashBps: 0 };
const allBonds: Allocation = { stocksBps: 0, bondsBps: 10_000, cashBps: 0 };
const allCash: Allocation = { stocksBps: 0, bondsBps: 0, cashBps: 10_000 };

/** A year with flat CPI (100,000) and zero returns; tests override single fields. */
const flatYear = (overrides: Partial<HistoricalYear> = {}): HistoricalYear => ({
  year: 2001,
  stocksBps: 0,
  bondsBps: 0,
  cashBps: 0,
  cpiThousandths: 100_000,
  ...overrides,
});

const arbitraryReturn = fc.integer({ min: -9_000, max: 10_000 });
const arbitraryYear = fc.record({
  year: fc.constant(2001),
  stocksBps: arbitraryReturn,
  bondsBps: arbitraryReturn,
  cashBps: arbitraryReturn,
  cpiThousandths: fc.integer({ min: 90_000, max: 120_000 }),
});
const arbitraryAllocation = fc
  .tuple(fc.integer({ min: 0, max: 10_000 }), fc.integer({ min: 0, max: 10_000 }))
  .map(([a, b]): Allocation => {
    const [low, high] = a < b ? [a, b] : [b, a];
    return { stocksBps: low, bondsBps: high - low, cashBps: 10_000 - high };
  });

describe('monthlyGrowthFactor', () => {
  it('golden: 6% stocks, flat CPI and no inflation → 1.06^(1/12) (closed form, G1)', () => {
    const factor = monthlyGrowthFactor(flatYear({ stocksBps: 600 }), 100_000, allStocks, 0);
    expect(Math.abs(factor / 1.004867550565343 - 1)).toBeLessThan(1e-14);
  });

  it('golden: zero real returns grow with the inflation Assumption, 1.03^(1/12) (G3)', () => {
    const factor = monthlyGrowthFactor(flatYear(), 100_000, allStocks, 300);
    expect(Math.abs(factor ** 12 / 1.03 - 1)).toBeLessThan(1e-13);
  });

  it('a return equal to that year’s CPI change has no real growth (AC-6)', () => {
    const year = flatYear({ stocksBps: 300, cpiThousandths: 103_000 });
    expect(Math.abs(monthlyGrowthFactor(year, 100_000, allStocks, 0) - 1)).toBeLessThan(1e-15);
  });

  it('uses the return of each asset class, weighted by the allocation (AC-6)', () => {
    const year = flatYear({ stocksBps: 1_000, bondsBps: 500, cashBps: 200 });
    const allocation = { stocksBps: 6_000, bondsBps: 3_000, cashBps: 1_000 };
    // 60% × 10% + 30% × 5% + 10% × 2% = 7.7%
    const factor = monthlyGrowthFactor(year, 100_000, allocation, 0);
    expect(Math.abs(factor ** 12 / 1.077 - 1)).toBeLessThan(1e-13);
  });

  it('is below 1 but positive in a crash year like 1931 (EC-8)', () => {
    const crash = flatYear({ stocksBps: -4_384 });
    const factor = monthlyGrowthFactor(crash, 100_000, allStocks, 300);
    expect(factor).toBeGreaterThan(0);
    expect(factor).toBeLessThan(1);
  });

  it('is positive and between the best and worst asset class (property, AC-6, EC-8)', () => {
    fc.assert(
      fc.property(
        arbitraryYear,
        fc.integer({ min: 90_000, max: 120_000 }),
        arbitraryAllocation,
        fc.integer({ min: 0, max: 2_000 }),
        (year, previousCpi, allocation, inflationBps) => {
          const factorOf = (mix: Allocation) =>
            monthlyGrowthFactor(year, previousCpi, mix, inflationBps);
          const single = [allStocks, allBonds, allCash].map(factorOf);
          const factor = factorOf(allocation);
          expect(factor).toBeGreaterThan(0);
          // The tolerance covers floating-point noise in the last digits.
          expect(factor).toBeGreaterThanOrEqual(Math.min(...single) * (1 - 1e-14));
          expect(factor).toBeLessThanOrEqual(Math.max(...single) * (1 + 1e-14));
        },
      ),
    );
  });
});
