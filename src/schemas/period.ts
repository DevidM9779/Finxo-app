import { z } from 'zod';

/** The most Periods a Projection can cover: the 50-year Horizon cap (product.md Glossary). */
export const MAX_HORIZON_PERIODS = 600;

/** A Period: one simulated month, indexed from the start month (0 = the first month). */
export const PeriodSchema = z
  .int({ error: 'Period must be a whole number of months from the start.' })
  .min(0, { error: 'Period must be zero or more.' })
  .max(MAX_HORIZON_PERIODS - 1, { error: 'Period must be within the 50-year Horizon.' });

/** A Horizon: how many Periods a simulation covers, 1–600 (50 years). */
export const HorizonSchema = z
  .int({ error: 'Horizon must be a whole number of months.' })
  .min(1, { error: 'Horizon must be at least one month.' })
  .max(MAX_HORIZON_PERIODS, { error: 'Horizon can be at most 50 years (600 months).' });

/**
 * The Start month: the calendar month (YYYY-MM, 2000-01 to 2099-12) that the FinancialProfile's
 * balances are from. Period 0 is this month.
 */
export const StartMonthSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, {
  error: 'Start month must look like 2026-12.',
});
