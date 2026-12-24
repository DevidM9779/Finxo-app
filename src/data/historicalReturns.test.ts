import { describe, expect, it } from 'vitest';

import { historicalReturns } from '@/data/historicalReturns';
import type { HistoricalYear } from '@/schemas/returns';

const { baseCpi, years } = historicalReturns;

function yearOf(year: number): HistoricalYear {
  const found = years.find((y) => y.year === year);
  if (!found) {
    throw new Error(`Missing year ${String(year)}`);
  }
  return found;
}

/** What $100 invested at the start of 1928 is worth at the end of `lastYear`. */
function valueOf100(field: 'stocksBps' | 'bondsBps' | 'cashBps', lastYear: number): number {
  return years
    .filter(({ year }) => year <= lastYear)
    .reduce((value, year) => value * (1 + year[field] / 10_000), 100);
}

describe('historicalReturns', () => {
  it('holds exactly the 98 consecutive years 1928–2025 (AC-1)', () => {
    expect(years.map(({ year }) => year)).toEqual(Array.from({ length: 98 }, (_, i) => 1928 + i));
  });

  it('starts from the December 1927 CPI (AC-1)', () => {
    expect(baseCpi).toEqual({ year: 1927, cpiThousandths: 17_300 });
  });

  it('matches the source in the spot-check years (AC-1)', () => {
    expect(yearOf(1931).stocksBps).toBe(-4_384);
    expect(yearOf(2008)).toMatchObject({ stocksBps: -3_655, bondsBps: 2_010 });
    expect(yearOf(2025)).toEqual({
      year: 2025,
      stocksBps: 1_778,
      bondsBps: 780,
      cashBps: 421,
      cpiThousandths: 324_054,
    });
  });

  // Reference: the source's published "Value of $100 invested at start of 1928" columns.
  it.each([
    ['stocksBps', 2025, 1_157_598.95],
    ['cashBps', 2025, 2_578.3],
    ['bondsBps', 2024, 7_159.45],
  ] as const)(
    'golden: %s compounded to %d is close to the published %d (AC-2)',
    (field, lastYear, published) => {
      expect(Math.abs(valueOf100(field, lastYear) / published - 1)).toBeLessThan(0.001); // 0.1%
    },
  );

  it('has average inflation between 3.0% and 3.1% a year', () => {
    const totalInflation = yearOf(2025).cpiThousandths / baseCpi.cpiThousandths;
    const average = totalInflation ** (1 / years.length) - 1;
    expect(average).toBeGreaterThan(0.03);
    expect(average).toBeLessThan(0.031);
  });

  it('uses the published 2025 bond return, not the 829 bps its cumulative column implies (EC-13)', () => {
    expect(yearOf(2025).bondsBps).toBe(780);
    const publishedCumulativeReturn = 7_752.88 / 7_159.45 - 1;
    expect(Math.round(publishedCumulativeReturn * 10_000)).toBe(829);
  });
});
