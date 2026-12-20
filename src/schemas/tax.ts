import { z } from 'zod';

import { CentsSchema, NonNegativeCentsSchema } from '@/schemas/money';
import { BasisPointsSchema } from '@/schemas/rates';

/**
 * Schemas for the US tax estimate (spec 001, ADR 0013, ADR 0017).
 * Glossary terms: FilingStatus, Earner, PreTaxDeduction, TaxEstimate, TaxOverride.
 */

/** The federal filing status the tax estimate uses. A surviving spouse uses `married-filing-jointly`. */
export const FilingStatusSchema = z.enum([
  'single',
  'married-filing-jointly',
  'married-filing-separately',
  'head-of-household',
]);
export type FilingStatus = z.infer<typeof FilingStatusSchema>;

/**
 * An Earner's monthly PreTaxDeductions, by kind:
 * - `retirement`: traditional 401(k)/403(b) deferrals. Lowers federal and state income tax, not FICA.
 * - `cafeteria`: Section 125 (payroll HSA, pre-tax premiums). Lowers federal income tax, FICA and state tax.
 */
export const PreTaxDeductionsSchema = z.object({
  retirement: NonNegativeCentsSchema,
  cafeteria: NonNegativeCentsSchema,
});
export type PreTaxDeductions = z.infer<typeof PreTaxDeductionsSchema>;

/** One wage earner in the household: monthly gross pay and PreTaxDeductions, in Cents. */
export const EarnerSchema = z
  .object({
    grossMonthlyIncome: NonNegativeCentsSchema,
    preTaxDeductions: PreTaxDeductionsSchema,
  })
  .refine(
    ({ grossMonthlyIncome, preTaxDeductions }) =>
      preTaxDeductions.retirement + preTaxDeductions.cafeteria <= grossMonthlyIncome,
    {
      error: 'Pre-tax deductions cannot be more than gross pay.',
      path: ['preTaxDeductions'],
    },
  );
export type Earner = z.infer<typeof EarnerSchema>;

/** The four tax components of a TaxEstimate. Each one is a `tax` Node. */
export const TaxComponentSchema = z.enum(['federal', 'socialSecurity', 'medicare', 'state']);
export type TaxComponent = z.infer<typeof TaxComponentSchema>;

/** Optional monthly, household-level TaxOverrides. Each one replaces that component's estimate. */
export const TaxOverridesSchema = z.object({
  federal: NonNegativeCentsSchema.optional(),
  socialSecurity: NonNegativeCentsSchema.optional(),
  medicare: NonNegativeCentsSchema.optional(),
  state: NonNegativeCentsSchema.optional(),
});
export type TaxOverrides = z.infer<typeof TaxOverridesSchema>;

/** The flat state income tax rate, 0–2,000 bps (0%–20%). Higher values are likely typos. */
export const StateTaxRateBpsSchema = BasisPointsSchema.max(2000, {
  error: 'State tax rate must be 20% (2,000 bps) or less.',
});

/** Everything the engine needs to estimate one household's taxes. */
export const TaxInputSchema = z
  .object({
    filingStatus: FilingStatusSchema,
    earners: z.array(EarnerSchema).min(1).max(2),
    stateTaxRateBps: StateTaxRateBpsSchema,
    overrides: TaxOverridesSchema.default({}),
  })
  .refine(
    ({ filingStatus, earners }) =>
      earners.length === 1 || filingStatus === 'married-filing-jointly',
    {
      error: 'Only married-filing-jointly can have two Earners.',
      path: ['earners'],
    },
  );
export type TaxInput = z.infer<typeof TaxInputSchema>;

/**
 * One federal income tax bracket: `rateBps` applies to taxable income up to `upTo` (annual Cents).
 * The last bracket is open-ended (`upTo: null`).
 */
export const TaxBracketSchema = z.object({
  upTo: NonNegativeCentsSchema.nullable(),
  rateBps: BasisPointsSchema,
});

/** True when every bracket but the last has a strictly ascending `upTo`, and only the last is open. */
function isValidBracketLadder(brackets: readonly z.infer<typeof TaxBracketSchema>[]): boolean {
  let previous = -1;
  return brackets.every(({ upTo }, index) => {
    const isLast = index === brackets.length - 1;
    if (upTo === null) {
      return isLast;
    }
    const ascending = !isLast && upTo > previous;
    previous = upTo;
    return ascending;
  });
}

/** The federal schedule for one FilingStatus: standard deduction and brackets, annual Cents. */
export const FederalScheduleSchema = z.object({
  standardDeduction: NonNegativeCentsSchema,
  brackets: z.array(TaxBracketSchema).min(1).refine(isValidBracketLadder, {
    error: 'Brackets must have strictly ascending limits, with only the last one open.',
  }),
});
export type FederalSchedule = z.infer<typeof FederalScheduleSchema>;

/**
 * Every parameter of the tax estimate for one tax year (ADR 0017): amounts in annual Cents,
 * rates in bps. `z.record` with the FilingStatus enum requires every status.
 */
export const TaxYearTableSchema = z.object({
  taxYear: z.int(),
  federal: z.record(FilingStatusSchema, FederalScheduleSchema),
  socialSecurity: z.object({
    rateBps: BasisPointsSchema,
    wageBase: NonNegativeCentsSchema,
  }),
  medicare: z.object({
    rateBps: BasisPointsSchema,
    additionalRateBps: BasisPointsSchema,
    additionalThreshold: z.record(FilingStatusSchema, NonNegativeCentsSchema),
  }),
});
export type TaxYearTable = z.infer<typeof TaxYearTableSchema>;

/** One tax component's monthly amount, and whether it is the engine's estimate or a TaxOverride. */
export const TaxComponentEstimateSchema = z.object({
  amount: CentsSchema,
  source: z.enum(['estimate', 'override']),
});
export type TaxComponentEstimate = z.infer<typeof TaxComponentEstimateSchema>;

/**
 * The engine's TaxEstimate: monthly Cents per component, plus Take-home pay
 * (gross − PreTaxDeductions − taxes). Take-home pay may be negative (EC-9, EC-15).
 */
export const TaxEstimateSchema = z.object({
  taxYear: z.int(),
  components: z.object({
    federal: TaxComponentEstimateSchema,
    socialSecurity: TaxComponentEstimateSchema,
    medicare: TaxComponentEstimateSchema,
    state: TaxComponentEstimateSchema,
  }),
  takeHomePay: CentsSchema,
});
export type TaxEstimate = z.infer<typeof TaxEstimateSchema>;
