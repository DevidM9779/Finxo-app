import { z } from 'zod';

import { BandSchema, GrowthSeriesSchema, SeedSchema, SignedBandSchema } from '@/schemas/growth';
import { ItemIdSchema } from '@/schemas/item';
import { CentsSchema, NonNegativeCentsSchema } from '@/schemas/money';
import { HorizonSchema, MAX_HORIZON_PERIODS, PeriodSchema } from '@/schemas/period';
import { FinancialProfileSchema } from '@/schemas/profile';

/**
 * The Baseline Projection: what it is computed from, and the result (spec 007, ADR 0023).
 * Glossary terms: Baseline, Projection, Band, Horizon, SpareCash, UncoveredShortfall, Net worth,
 * Equity. Amounts are Cents, time is Periods.
 */

export const ProjectionInputSchema = z.object({
  profile: FinancialProfileSchema,
  horizonPeriods: HorizonSchema,
  seed: SeedSchema,
});
export type ProjectionInput = z.infer<typeof ProjectionInputSchema>;

/** One Period of a Projection. */
export const ProjectionRowSchema = z.object({
  period: PeriodSchema,
  /** Accounts + Assets − Debts − UncoveredShortfall. */
  netWorth: SignedBandSchema,
  /** All Accounts together, never below 0. */
  accounts: BandSchema,
  uncoveredShortfall: BandSchema,
  assets: NonNegativeCentsSchema,
  debts: NonNegativeCentsSchema,
  cumulativeInterest: NonNegativeCentsSchema,
});
export type ProjectionRow = z.infer<typeof ProjectionRowSchema>;

/** The same values in both views: Today's dollars (the default view) and Nominal. */
export function inBothViews<Schema extends z.ZodType>(schema: Schema) {
  return z.object({ todaysDollars: schema, nominal: schema });
}

export const ProjectionSchema = z.object({
  startingNetWorth: CentsSchema,
  /** SpareCash in Period 0: Unallocated minus Shortfall. */
  firstSpareCash: CentsSchema,
  /** `null` is the simulated cash savings pot. */
  spareCashAccountId: ItemIdSchema.nullable(),
  rows: inBothViews(z.array(ProjectionRowSchema).max(MAX_HORIZON_PERIODS)),
  /** Every Account in profile order, then the simulated pot if it was used. */
  accounts: z.array(z.object({ accountId: ItemIdSchema.nullable(), series: GrowthSeriesSchema })),
  /** One per Asset with a linked Debt. */
  equity: z.array(
    z.object({
      assetId: ItemIdSchema,
      start: CentsSchema,
      series: inBothViews(z.array(CentsSchema).max(MAX_HORIZON_PERIODS)),
    }),
  ),
  debts: z.array(
    z.object({
      debtId: ItemIdSchema,
      /** `null` when the Debt isn't paid off within 50 years. */
      periodsToPayoff: z.int().min(0).max(MAX_HORIZON_PERIODS).nullable(),
      totalInterest: inBothViews(NonNegativeCentsSchema),
    }),
  ),
});
export type Projection = z.infer<typeof ProjectionSchema>;
