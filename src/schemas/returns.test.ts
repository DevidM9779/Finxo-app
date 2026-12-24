import { describe, expect, it } from 'vitest';

import { HistoricalReturnsSchema } from '@/schemas/returns';

/** A valid HistoricalYear; tests override single fields. */
const historicalYear = (year: number, overrides: Record<string, unknown> = {}) => ({
  year,
  stocksBps: 1_000,
  bondsBps: 400,
  cashBps: 200,
  cpiThousandths: 100_000,
  ...overrides,
});

/** `count` consecutive years from 2001, with the base CPI for December 2000. */
const dataset = (count = 20) => ({
  baseCpi: { year: 2000, cpiThousandths: 100_000 },
  years: Array.from({ length: count }, (_, i) => historicalYear(2001 + i)),
});

/** The 20-year dataset with the year at `index` replaced. */
const datasetWith = (index: number, overrides: Record<string, unknown>) => {
  const valid = dataset();
  return {
    ...valid,
    years: valid.years.map((year, i) => (i === index ? { ...year, ...overrides } : year)),
  };
};

describe('HistoricalReturnsSchema', () => {
  it('accepts 20 consecutive years with the base CPI for the year before', () => {
    expect(HistoricalReturnsSchema.parse(dataset())).toEqual(dataset());
  });

  it('rejects 19 years (EC-12)', () => {
    expect(HistoricalReturnsSchema.safeParse(dataset(19)).success).toBe(false);
  });

  it.each([
    ['a gap', 19, 2021],
    ['a duplicate year', 5, 2005],
    ['years out of order', 0, 2002],
  ])('rejects %s (EC-12)', (_label, index, year) => {
    const result = HistoricalReturnsSchema.safeParse(datasetWith(index, { year }));
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toContainEqual(['years']);
  });

  it.each([1999, 2001])('rejects a base CPI for %d instead of 2000 (EC-12)', (year) => {
    const result = HistoricalReturnsSchema.safeParse({
      ...dataset(),
      baseCpi: { year, cpiThousandths: 100_000 },
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['baseCpi', 'year']]);
  });

  it.each([0, -1, 100.5])('rejects cpiThousandths %d (EC-12)', (cpiThousandths) => {
    expect(HistoricalReturnsSchema.safeParse(datasetWith(3, { cpiThousandths })).success).toBe(
      false,
    );
    expect(
      HistoricalReturnsSchema.safeParse({ ...dataset(), baseCpi: { year: 2000, cpiThousandths } })
        .success,
    ).toBe(false);
  });

  it.each(['stocksBps', 'bondsBps', 'cashBps'])(
    '%s may be negative, but not a total loss or a fraction (EC-12)',
    (field) => {
      const accepts = (bps: unknown) =>
        HistoricalReturnsSchema.safeParse(datasetWith(3, { [field]: bps })).success;
      expect(accepts(-9_999)).toBe(true);
      expect(accepts(-10_000)).toBe(false);
      expect(accepts(12.5)).toBe(false);
      expect(accepts(100_000)).toBe(true);
      expect(accepts(100_001)).toBe(false);
      expect(accepts('1000')).toBe(false);
    },
  );
});
