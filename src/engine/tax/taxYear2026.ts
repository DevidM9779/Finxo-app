import { cents } from '@/engine/money';
import type { FederalSchedule, TaxYearTable } from '@/schemas/tax';

/**
 * The 2026 US tax parameters for the tax estimate (ADR 0013, ADR 0017).
 * Amounts are annual Cents, rates are bps. `taxYear` is shown to users as an Assumption.
 *
 * Sources:
 * - IRS Rev. Proc. 2025-32 §4.01 Tables 1–4 (tax rate schedules) and §4.14(1) (standard deduction):
 *   https://www.irs.gov/pub/irs-drop/rp-25-32.pdf
 * - SSA 2026 contribution and benefit base: https://www.ssa.gov/oact/cola/cbb.html
 * - IRC §3101(a) (Social Security), §3101(b)(1)–(2) (Medicare, Additional Medicare).
 *
 * Update policy (ADR 0017): a new spec adds the next year's table once the IRS and SSA publish it.
 */

/** The seven 2026 rates in bps, lowest first; the last bracket is open-ended. */
const RATES_BPS = [1000, 1200, 2200, 2400, 3200, 3500, 3700] as const;

/** Builds a schedule from the six bracket limits (in Cents) and the standard deduction. */
function schedule(standardDeduction: number, limits: readonly number[]): FederalSchedule {
  return {
    standardDeduction: cents(standardDeduction),
    brackets: RATES_BPS.map((rateBps, index) => {
      const limit = limits[index];
      return { upTo: limit === undefined ? null : cents(limit), rateBps };
    }),
  };
}

export const taxYear2026: TaxYearTable = {
  taxYear: 2026,
  federal: {
    // Rev. Proc. 2025-32 §4.14(1): $16,100. §4.01 Table 3 (unmarried individuals):
    // $12,400 / $50,400 / $105,700 / $201,775 / $256,225 / $640,600.
    single: schedule(
      1_610_000,
      [1_240_000, 5_040_000, 10_570_000, 20_177_500, 25_622_500, 64_060_000],
    ),
    // §4.14(1): $32,200. §4.01 Table 1 (joint returns and surviving spouses):
    // $24,800 / $100,800 / $211,400 / $403,550 / $512,450 / $768,700.
    'married-filing-jointly': schedule(
      3_220_000,
      [2_480_000, 10_080_000, 21_140_000, 40_355_000, 51_245_000, 76_870_000],
    ),
    // §4.14(1): $16,100. §4.01 Table 4 (separate returns):
    // $12,400 / $50,400 / $105,700 / $201,775 / $256,225 / $384,350.
    'married-filing-separately': schedule(
      1_610_000,
      [1_240_000, 5_040_000, 10_570_000, 20_177_500, 25_622_500, 38_435_000],
    ),
    // §4.14(1): $24,150. §4.01 Table 2 (heads of households):
    // $17,700 / $67,450 / $105,700 / $201,750 / $256,200 / $640,600.
    'head-of-household': schedule(
      2_415_000,
      [1_770_000, 6_745_000, 10_570_000, 20_175_000, 25_620_000, 64_060_000],
    ),
  },
  socialSecurity: {
    // IRC §3101(a): 6.2% employee share.
    rateBps: 620,
    // SSA 2026 contribution and benefit base: $184,500.
    wageBase: cents(18_450_000),
  },
  medicare: {
    // IRC §3101(b)(1): 1.45%.
    rateBps: 145,
    // IRC §3101(b)(2): 0.9% Additional Medicare tax on wages above the threshold.
    additionalRateBps: 90,
    // IRC §3101(b)(2): $200,000 / $250,000 joint / $125,000 separate. Not inflation-indexed.
    additionalThreshold: {
      single: cents(20_000_000),
      'married-filing-jointly': cents(25_000_000),
      'married-filing-separately': cents(12_500_000),
      'head-of-household': cents(20_000_000),
    },
  },
};
