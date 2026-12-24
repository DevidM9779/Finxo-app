import { describe, expect, it } from 'vitest';

import { growthDatasets, growthGoldenCases, marketPathGoldens } from '@/engine/__fixtures__/growth';
import { GrowthRowSchema, GrowthSimulationInputSchema } from '@/schemas/growth';
import { HistoricalReturnsSchema } from '@/schemas/returns';

const cases = growthGoldenCases.map((c) => [c.id, c] as const);

describe('growth golden fixture', () => {
  it('has unique IDs G1–G11', () => {
    expect(growthGoldenCases.map((c) => c.id)).toEqual(
      Array.from({ length: 11 }, (_, i) => `G${String(i + 1)}`),
    );
  });

  it('marks the cases that need the bundled dataset', () => {
    const bundled = growthGoldenCases.filter((c) => c.dataset === 'bundled').map((c) => c.id);
    expect(bundled).toEqual(['G9', 'G10', 'G11']);
  });

  it.each(Object.entries(growthDatasets))(
    'synthetic dataset %s has 20 years and parses with HistoricalReturnsSchema',
    (_name, dataset) => {
      expect(HistoricalReturnsSchema.parse(dataset).years).toHaveLength(20);
    },
  );

  it.each(cases)('%s: its input parses with GrowthSimulationInputSchema', (_id, { input }) => {
    expect(GrowthSimulationInputSchema.safeParse(input).success).toBe(true);
  });

  it.each(cases)('%s: its expected rows are valid and within the Horizon', (_id, golden) => {
    const { input, expected } = golden;
    expect(expected.accounts).toHaveLength(input.accounts.length);
    for (const rows of [...expected.accounts, expected.total]) {
      expect(rows.length).toBeGreaterThan(0);
      for (const { period, nominal, todaysDollars } of rows) {
        expect(period).toBeLessThan(input.horizonPeriods);
        for (const row of [nominal, todaysDollars]) {
          expect(row.period).toBe(period);
          expect(GrowthRowSchema.safeParse(row).success).toBe(true); // includes BandSchema
        }
      }
    }
  });

  it.each(marketPathGoldens)(
    '$id MarketPaths have indexes within the $yearCount-year dataset',
    ({ yearCount, firstIndexes }) => {
      for (const index of firstIndexes.flat()) {
        expect(Number.isInteger(index) && index >= 0 && index < yearCount).toBe(true);
      }
    },
  );
});
