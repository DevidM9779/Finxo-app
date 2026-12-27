import { z } from 'zod';

import { AccountSchema } from '@/schemas/account';
import { CentsSchema, NonNegativeCentsSchema } from '@/schemas/money';
import { HorizonSchema, MAX_HORIZON_PERIODS, PeriodSchema } from '@/schemas/period';
import { BasisPointsSchema } from '@/schemas/rates';

/**
 * Schemas for the growth engine (spec 003, ADRs 0011 and 0019).
 * Glossary terms: Band, Assumptions, ContributionGrowth, MarketPath, GrowthProjection.
 * Amounts are Cents, rates are bps, time is Periods.
 */

/** An estimate range: pessimistic / median / optimistic (10th / 50th / 90th percentile). */
const ordered = ({ p10, p50, p90 }: { p10: number; p50: number; p90: number }) =>
  p10 <= p50 && p50 <= p90;
const orderError = { error: 'A Band must be ordered: p10 ≤ p50 ≤ p90.' };

export const BandSchema = z
  .object({
    p10: NonNegativeCentsSchema,
    p50: NonNegativeCentsSchema,
    p90: NonNegativeCentsSchema,
  })
  .refine(ordered, orderError);
export type Band = z.infer<typeof BandSchema>;

/** A Band whose values may be negative, such as Net worth. */
export const SignedBandSchema = z
  .object({ p10: CentsSchema, p50: CentsSchema, p90: CentsSchema })
  .refine(ordered, orderError);
export type SignedBand = z.infer<typeof SignedBandSchema>;

/** A yearly Assumption of 0%–20%. Higher values are likely typos. */
const YearlyAssumptionBpsSchema = BasisPointsSchema.max(2_000, {
  error: 'Rate can be at most 20% a year (2,000 bps).',
});

/**
 * The Assumptions behind a GrowthProjection. A missing `contributionGrowthBps` means
 * "ContributionGrowth equals inflation": the engine resolves it, so it stays visible as a default.
 */
export const GrowthAssumptionsSchema = z.object({
  inflationBps: YearlyAssumptionBpsSchema.default(300),
  contributionGrowthBps: YearlyAssumptionBpsSchema.optional(),
  /** How many MarketPaths are simulated. */
  runs: z
    .int({ error: 'Runs must be a whole number.' })
    .min(100, { error: 'At least 100 runs are needed for a Band.' })
    .max(10_000, { error: 'At most 10,000 runs are allowed.' })
    .default(1_000),
  /** How many consecutive historical years each sampled block covers. */
  blockYears: z
    .int({ error: 'Block length must be a whole number of years.' })
    .min(1, { error: 'Block length must be at least one year.' })
    .max(20, { error: 'Block length can be at most 20 years.' })
    .default(5),
});
export type GrowthAssumptions = z.infer<typeof GrowthAssumptionsSchema>;

/**
 * One Account to grow. `grossMonthlyIncome` is the Earner's gross pay, which its EmployerMatch is
 * based on. Pay belongs to the Earner, not the Account, so it is passed next to the Account.
 */
export const AccountGrowthInputSchema = z
  .object({
    account: AccountSchema,
    grossMonthlyIncome: NonNegativeCentsSchema.optional(),
  })
  .refine(
    ({ account, grossMonthlyIncome }) =>
      account.employerMatch === undefined || grossMonthlyIncome !== undefined,
    { error: 'An employer match needs the gross monthly income.', path: ['grossMonthlyIncome'] },
  );
export type AccountGrowthInput = z.infer<typeof AccountGrowthInputSchema>;

/** The same seed gives the same MarketPaths: any unsigned 32-bit integer. */
export const SeedSchema = z
  .int({ error: 'Seed must be a whole number.' })
  .min(0, { error: 'Seed must be zero or more.' })
  .max(4_294_967_295, { error: 'Seed must be 4,294,967,295 or less.' });

/** Everything `simulateGrowth` needs besides the HistoricalReturns. */
export const GrowthSimulationInputSchema = z.object({
  accounts: z
    .array(AccountGrowthInputSchema)
    .min(1, { error: 'At least one account is needed.' })
    .max(20, { error: 'At most 20 accounts are allowed.' }),
  horizonPeriods: HorizonSchema,
  assumptions: GrowthAssumptionsSchema,
  seed: SeedSchema,
});
export type GrowthSimulationInput = z.infer<typeof GrowthSimulationInputSchema>;

/** One Period of a GrowthProjection. `balance` is the Band of end-of-Period balances. */
export const GrowthRowSchema = z.object({
  period: PeriodSchema,
  balance: BandSchema,
  cumulativeContributions: NonNegativeCentsSchema,
  cumulativeEmployerMatch: NonNegativeCentsSchema,
});
export type GrowthRow = z.infer<typeof GrowthRowSchema>;

/** The same rows in both views: Today's dollars (the default view) and Nominal. */
export const GrowthSeriesSchema = z.object({
  todaysDollars: z.array(GrowthRowSchema).max(MAX_HORIZON_PERIODS),
  nominal: z.array(GrowthRowSchema).max(MAX_HORIZON_PERIODS),
});
export type GrowthSeries = z.infer<typeof GrowthSeriesSchema>;

/**
 * A GrowthProjection: one series per Account, in input order, and one for all Accounts together.
 * Percentiles don't add up, so the total has its own Bands.
 */
export const GrowthProjectionSchema = z.object({
  accounts: z.array(GrowthSeriesSchema),
  total: GrowthSeriesSchema,
});
export type GrowthProjection = z.infer<typeof GrowthProjectionSchema>;
