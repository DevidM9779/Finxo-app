import { describe, expect, it } from 'vitest';

import { historicalReturns } from '@/data/historicalReturns';
import { growthGoldenCases } from '@/engine/__fixtures__/growth';
import { simulateGrowth } from '@/engine/growth/simulateGrowth';
import {
  GrowthProjectionSchema,
  GrowthSimulationInputSchema,
  type GrowthProjection,
} from '@/schemas/growth';

/**
 * Golden cases that need the bundled HistoricalReturns. They live here because the engine and its
 * tests may not import data (ADR 0014).
 */

/** Runs a golden case and checks every sampled Period, in both views, per Account and in total. */
function expectGolden(id: string): GrowthProjection {
  const golden = growthGoldenCases.find((c) => c.id === id);
  if (golden?.dataset !== 'bundled') {
    throw new Error(`No golden case ${id} on the bundled dataset`);
  }
  const input = GrowthSimulationInputSchema.parse(golden.input);
  const projection = simulateGrowth(input, historicalReturns);

  expect(projection.accounts).toHaveLength(input.accounts.length);
  const expectedSeries = [...golden.expected.accounts, golden.expected.total];
  [...projection.accounts, projection.total].forEach((series, i) => {
    expect(series.nominal).toHaveLength(input.horizonPeriods);
    expect(series.todaysDollars).toHaveLength(input.horizonPeriods);
    for (const { period, nominal, todaysDollars } of expectedSeries[i] ?? []) {
      expect(series.nominal[period]).toEqual(nominal);
      expect(series.todaysDollars[period]).toEqual(todaysDollars);
    }
  });
  return projection;
}

describe('simulateGrowth on the bundled HistoricalReturns', () => {
  it('golden G9: three Accounts over 30 years (AC-7, AC-12)', () => {
    const { accounts, total } = expectGolden('G9');
    // Percentiles don't add up: the total needs its own Band.
    const summedP10 = accounts.reduce(
      (sum, { nominal }) => sum + (nominal[359]?.balance.p10 ?? Number.NaN),
      0,
    );
    expect(summedP10).toBe(129_702_705);
    expect(total.nominal[359]?.balance.p10).toBe(133_663_682);
  });

  it('golden G10: $10M in stocks over 50 years stays exact (EC-2, EC-7)', () => {
    const projection = expectGolden('G10');
    expect(GrowthProjectionSchema.safeParse(projection).success).toBe(true);
  });

  it('golden G11: an empty Account stays at 0 (EC-1)', () => {
    expectGolden('G11');
  });
});
