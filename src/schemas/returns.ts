import { z } from 'zod';

/**
 * Schemas for HistoricalReturns, the bundled US return dataset (spec 003, ADRs 0012 and 0019).
 * Returns are Nominal, in bps. Consumer prices are December CPI-U index values × 1,000.
 */

/** Fewer years than this can't give a meaningful Band. */
const MIN_DATASET_YEARS = 20;

/**
 * One year's Nominal return in bps. Unlike `BasisPointsSchema` it may be negative, but never a
 * total loss (−10,000) or worse.
 */
export const ReturnBpsSchema = z
  .int({ error: 'Return must be a whole number of basis points (1% = 100).' })
  .min(-9_999, { error: 'Return must be more than −100%.' })
  .max(100_000, { error: 'Return must be 1,000% or less.' });

/** A December CPI-U index value × 1,000, e.g. 324.054 → 324,054. */
const CpiThousandthsSchema = z
  .int({ error: 'CPI must be a whole number of thousandths.' })
  .positive({ error: 'CPI must be more than zero.' });

/** One calendar year of HistoricalReturns. */
export const HistoricalYearSchema = z.object({
  year: z.int(),
  stocksBps: ReturnBpsSchema,
  bondsBps: ReturnBpsSchema,
  cashBps: ReturnBpsSchema,
  cpiThousandths: CpiThousandthsSchema,
});
export type HistoricalYear = z.infer<typeof HistoricalYearSchema>;

/**
 * HistoricalReturns: consecutive years of returns, plus the CPI of the December before the first
 * year (`baseCpi`), which is needed to compute the first year's inflation.
 */
export const HistoricalReturnsSchema = z
  .object({
    baseCpi: z.object({ year: z.int(), cpiThousandths: CpiThousandthsSchema }),
    years: z.array(HistoricalYearSchema).min(MIN_DATASET_YEARS, {
      error: `The dataset must cover at least ${String(MIN_DATASET_YEARS)} years.`,
    }),
  })
  .refine(
    ({ years }) => years.every(({ year }, i) => i === 0 || year === (years[i - 1]?.year ?? 0) + 1),
    { error: 'Years must be consecutive.', path: ['years'] },
  )
  .refine(({ baseCpi, years }) => baseCpi.year === (years[0]?.year ?? 0) - 1, {
    error: 'The base CPI must be for the year before the first year.',
    path: ['baseCpi', 'year'],
  });
export type HistoricalReturns = z.infer<typeof HistoricalReturnsSchema>;
