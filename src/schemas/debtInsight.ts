import { z } from 'zod';

import { DebtSchema, ExtraPaymentSchema } from '@/schemas/debt';
import { GrowthAssumptionsSchema } from '@/schemas/growth';
import { NonNegativeCentsSchema } from '@/schemas/money';
import { MAX_HORIZON_PERIODS, PeriodSchema } from '@/schemas/period';
import { inBothViews } from '@/schemas/projection';

/**
 * The DebtInsight: the DebtSchedules of one Debt next to each other (spec 008). Amounts are Cents,
 * rates are bps, time is Periods.
 */

export const DebtInsightInputSchema = z.object({
  debt: DebtSchema,
  extraPayments: z.array(ExtraPaymentSchema),
  inflationBps: GrowthAssumptionsSchema.shape.inflationBps,
});
export type DebtInsightInput = z.infer<typeof DebtInsightInputSchema>;

/** One payment: what it is split into, and the balance after it. */
export const DebtInsightRowSchema = z.object({
  period: PeriodSchema,
  interest: NonNegativeCentsSchema,
  /** The principal of the regular payment. */
  principal: NonNegativeCentsSchema,
  extra: NonNegativeCentsSchema,
  balance: NonNegativeCentsSchema,
});
export type DebtInsightRow = z.infer<typeof DebtInsightRowSchema>;

export const DebtPlanSchema = z.object({
  rows: inBothViews(z.array(DebtInsightRowSchema).max(MAX_HORIZON_PERIODS)),
  totalInterest: inBothViews(NonNegativeCentsSchema),
  /** `null` when the Debt isn't paid off within 50 years. */
  periodsToPayoff: z.int().min(0).max(MAX_HORIZON_PERIODS).nullable(),
  /** The first Period in which principal and extra are more than the interest. */
  mostlyPrincipalFrom: PeriodSchema.nullable(),
});
export type DebtPlan = z.infer<typeof DebtPlanSchema>;

export const DebtInsightSchema = z.object({
  /** The regular payment. */
  current: DebtPlanSchema,
  /** The MinimumPayment only. `null` for an `amortized` Debt. */
  minimum: DebtPlanSchema.nullable(),
  /** With the ExtraPayments. `null` without any. */
  withExtra: DebtPlanSchema.nullable(),
});
export type DebtInsight = z.infer<typeof DebtInsightSchema>;
