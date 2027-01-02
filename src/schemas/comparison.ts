import { z } from 'zod';

import { SignedBandSchema } from '@/schemas/growth';
import { CentsSchema } from '@/schemas/money';
import { MAX_HORIZON_PERIODS, PeriodSchema } from '@/schemas/period';
import { inBothViews, ProjectionSchema } from '@/schemas/projection';

/**
 * The results of a Comparison between a Scenario and the Baseline (spec 008, ADR 0024).
 * Glossary terms: Comparison, NetWorthGap, MonthlyEffect. Amounts are Cents, time is Periods.
 */

/**
 * How much a Scenario changes what is left over each month once every Change has started. All four
 * amounts but `period` are changes against the Baseline, in the Start month's dollars.
 */
export const MonthlyEffectSchema = z.object({
  /** The last start of a Change that isn't a `lump-sum`. */
  period: PeriodSchema,
  leftOver: CentsSchema,
  takeHomePay: CentsSchema,
  preTaxContributions: CentsSchema,
});
export type MonthlyEffect = z.infer<typeof MonthlyEffectSchema>;

/** A Scenario's Projection next to the Baseline's. Its input is `ProjectionInputSchema`. */
export const ComparisonSchema = z.object({
  baseline: ProjectionSchema,
  scenario: ProjectionSchema,
  /** Scenario minus Baseline Net worth in the same MarketPath, as a Band over all of them. */
  netWorthGap: inBothViews(z.array(SignedBandSchema).max(MAX_HORIZON_PERIODS)),
  /** The first Period with negative SpareCash. */
  firstShortfall: z.object({
    baseline: PeriodSchema.nullable(),
    scenario: PeriodSchema.nullable(),
  }),
  /** `null` without Changes, or with only lump sums. */
  monthlyEffect: MonthlyEffectSchema.nullable(),
});
export type Comparison = z.infer<typeof ComparisonSchema>;
