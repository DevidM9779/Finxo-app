import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { FilingStatusSchema, TaxYearTableSchema } from '@/schemas/tax';

import { taxYear2026 } from './taxYear2026';

/** Rev. Proc. 2025-32 §4.01 (Tables 1–4) bracket limits in Cents, then the open 37% bracket. */
const expectedBrackets = {
  single: [1_240_000, 5_040_000, 10_570_000, 20_177_500, 25_622_500, 64_060_000, null],
  'married-filing-jointly': [
    2_480_000,
    10_080_000,
    21_140_000,
    40_355_000,
    51_245_000,
    76_870_000,
    null,
  ],
  'married-filing-separately': [
    1_240_000,
    5_040_000,
    10_570_000,
    20_177_500,
    25_622_500,
    38_435_000,
    null,
  ],
  'head-of-household': [1_770_000, 6_745_000, 10_570_000, 20_175_000, 25_620_000, 64_060_000, null],
} as const;

/** The seven 2026 rates, in bps, for every FilingStatus (§4.01). */
const expectedRatesBps = [1000, 1200, 2200, 2400, 3200, 3500, 3700];

/** Rev. Proc. 2025-32 §4.14(1) standard deductions in Cents. */
const expectedStandardDeduction = {
  single: 1_610_000,
  'married-filing-jointly': 3_220_000,
  'married-filing-separately': 1_610_000,
  'head-of-household': 2_415_000,
} as const;

/** IRC §3101(b)(2) Additional Medicare thresholds in Cents (not inflation-indexed). */
const expectedAdditionalMedicareThreshold = {
  single: 20_000_000,
  'married-filing-jointly': 25_000_000,
  'married-filing-separately': 12_500_000,
  'head-of-household': 20_000_000,
} as const;

const filingStatuses = FilingStatusSchema.options;

describe('taxYear2026', () => {
  it('parses with TaxYearTableSchema and is labeled tax year 2026', () => {
    expect(TaxYearTableSchema.parse(taxYear2026)).toEqual(taxYear2026);
    expect(taxYear2026.taxYear).toBe(2026);
  });

  it.each(filingStatuses)('holds the Rev. Proc. 2025-32 schedule for %s', (status) => {
    const schedule = taxYear2026.federal[status];
    expect(schedule.standardDeduction).toBe(expectedStandardDeduction[status]);
    expect(schedule.brackets.map((bracket) => bracket.upTo)).toEqual(expectedBrackets[status]);
    expect(schedule.brackets.map((bracket) => bracket.rateBps)).toEqual(expectedRatesBps);
  });

  it('holds the 2026 FICA parameters (SSA wage base, IRC §3101)', () => {
    expect(taxYear2026.socialSecurity).toEqual({ rateBps: 620, wageBase: 18_450_000 });
    expect(taxYear2026.medicare).toEqual({
      rateBps: 145,
      additionalRateBps: 90,
      additionalThreshold: expectedAdditionalMedicareThreshold,
    });
  });

  it('has an ascending bracket ladder with an open top bracket for every FilingStatus (P13)', () => {
    fc.assert(
      fc.property(fc.constantFrom(...filingStatuses), (status) => {
        const { brackets } = taxYear2026.federal[status];
        const limits = brackets.slice(0, -1).map((bracket) => bracket.upTo);
        limits.forEach((limit, index) => {
          expect(limit).not.toBeNull();
          if (index > 0) {
            expect(limit).toBeGreaterThan(limits[index - 1] ?? Number.POSITIVE_INFINITY);
          }
        });
        brackets.forEach((bracket, index) => {
          if (index > 0) {
            expect(bracket.rateBps).toBeGreaterThanOrEqual(brackets[index - 1]?.rateBps ?? 0);
          }
        });
        expect(brackets.at(-1)?.upTo).toBeNull();
      }),
    );
  });
});
