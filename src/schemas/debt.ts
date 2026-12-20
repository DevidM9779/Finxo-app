import { z } from 'zod';

import { NonNegativeCentsSchema, PositiveCentsSchema } from '@/schemas/money';
import { HorizonSchema, MAX_HORIZON_PERIODS, PeriodSchema } from '@/schemas/period';
import { BasisPointsSchema } from '@/schemas/rates';

/**
 * Schemas for the debt engine (spec 002, ADR 0018).
 * Glossary terms: Debt (`revolving` | `amortized`), LoanType, MinimumPayment, ExtraPayment, DebtSchedule.
 * Amounts are Cents, rates are bps, time is Periods.
 */

/** An APR in bps, 0–9,999 (0%–99.99%). Higher values are likely typos. */
export const AprBpsSchema = BasisPointsSchema.max(9_999, {
  error: 'APR must be less than 100% (9,999 bps or less).',
});

/** The LoanType of an `amortized` Debt. In v1 it is a label: the math is the same for all three. */
export const LoanTypeSchema = z.enum(['mortgage', 'auto', 'student']);
export type LoanType = z.infer<typeof LoanTypeSchema>;

/**
 * How a `revolving` Debt is paid each Period:
 * - `minimum`: the MinimumPayment, recalculated every Period.
 * - `fixed`: a constant monthly amount. If it is below that Period's MinimumPayment, the
 *   MinimumPayment is paid instead.
 */
export const RevolvingPaymentPlanSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('minimum') }),
  z.object({ kind: z.literal('fixed'), monthlyPayment: PositiveCentsSchema }),
]);
export type RevolvingPaymentPlan = z.infer<typeof RevolvingPaymentPlanSchema>;

/**
 * What fixes an `amortized` Debt's regular payment:
 * - `term`: the remaining term in months; the engine derives the scheduled payment.
 * - `payment`: the monthly payment from a statement; the engine derives the payoff.
 */
export const AmortizedPaymentTermsSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('term'),
    remainingTermMonths: z
      .int({ error: 'Remaining term must be a whole number of months.' })
      .min(1, { error: 'Remaining term must be at least one month.' })
      .max(MAX_HORIZON_PERIODS, { error: 'Remaining term can be at most 50 years (600 months).' }),
  }),
  z.object({ kind: z.literal('payment'), monthlyPayment: PositiveCentsSchema }),
]);
export type AmortizedPaymentTerms = z.infer<typeof AmortizedPaymentTermsSchema>;

/** A credit-card-style Debt: interest compounds monthly on the unpaid balance. */
export const RevolvingDebtSchema = z.object({
  form: z.literal('revolving'),
  balance: NonNegativeCentsSchema,
  aprBps: AprBpsSchema,
  paymentPlan: RevolvingPaymentPlanSchema,
});
export type RevolvingDebt = z.infer<typeof RevolvingDebtSchema>;

/** 10,000 bps × 12 months: B × aprBps / 120,000 is one Period's interest in Cents. */
const CENT_BPS_PER_MONTHLY_CENT = 120_000n;

/**
 * True when `monthlyPayment` is more than the first Period's interest as the engine rounds it,
 * `roundCents(balance × aprBps / 120,000)` (half away from zero). Exact integer test, no engine
 * import: for x ≥ 0 and an integer m, m > round(x) ⇔ x < m − ½ ⇔ 2·B·a < 120,000·(2m − 1).
 */
function paymentCoversInterest(balance: number, aprBps: number, monthlyPayment: number): boolean {
  return (
    2n * BigInt(balance) * BigInt(aprBps) <
    CENT_BPS_PER_MONTHLY_CENT * (2n * BigInt(monthlyPayment) - 1n)
  );
}

/**
 * A fixed-term loan (mortgage, auto, student). Each payment splits into principal and interest.
 * A `payment` loan must pay more than the first Period's interest: amortized Debts never
 * negatively amortize (AC-6, EC-9).
 */
export const AmortizedDebtSchema = z
  .object({
    form: z.literal('amortized'),
    loanType: LoanTypeSchema,
    balance: NonNegativeCentsSchema,
    aprBps: AprBpsSchema,
    paymentTerms: AmortizedPaymentTermsSchema,
  })
  .refine(
    ({ balance, aprBps, paymentTerms }) =>
      paymentTerms.kind !== 'payment' ||
      paymentCoversInterest(balance, aprBps, paymentTerms.monthlyPayment),
    {
      error: "This payment doesn't cover the monthly interest.",
      path: ['paymentTerms', 'monthlyPayment'],
    },
  );
export type AmortizedDebt = z.infer<typeof AmortizedDebtSchema>;

/** A balance owed, with an APR, in one of two forms: `revolving` or `amortized`. */
export const DebtSchema = z.discriminatedUnion('form', [RevolvingDebtSchema, AmortizedDebtSchema]);
export type Debt = z.infer<typeof DebtSchema>;

/**
 * An ExtraPayment: a Change that adds money to a Debt's principal on top of its regular payment.
 * - `recurring`: `amount` every Period from `fromPeriod` to `untilPeriod` (inclusive), or until
 *   payoff when `untilPeriod` is missing.
 * - `lump-sum`: `amount` once, in `atPeriod`.
 * The regular payment stays the same (no recast), so the Debt is paid off sooner.
 */
export const ExtraPaymentSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('recurring'),
      amount: PositiveCentsSchema,
      fromPeriod: PeriodSchema,
      untilPeriod: PeriodSchema.optional(),
    })
    .refine(
      ({ fromPeriod, untilPeriod }) => untilPeriod === undefined || untilPeriod >= fromPeriod,
      { error: 'The last month must not be before the first month.', path: ['untilPeriod'] },
    ),
  z.object({ kind: z.literal('lump-sum'), amount: PositiveCentsSchema, atPeriod: PeriodSchema }),
]);
export type ExtraPayment = z.infer<typeof ExtraPaymentSchema>;

/** Everything `simulateDebt` needs: one Debt, its ExtraPayments and the Horizon in Periods. */
export const DebtSimulationInputSchema = z.object({
  debt: DebtSchema,
  extraPayments: z.array(ExtraPaymentSchema).default([]),
  horizonPeriods: HorizonSchema,
});
export type DebtSimulationInput = z.infer<typeof DebtSimulationInputSchema>;

/**
 * One Period of a DebtSchedule, in Cents. Interest accrues on `startBalance`; the payment is made
 * at the end of the Period: `payment = interest + scheduledPrincipal + extraPrincipal` and
 * `endBalance = startBalance + interest − payment`.
 */
export const DebtScheduleRowSchema = z.object({
  period: PeriodSchema,
  startBalance: NonNegativeCentsSchema,
  interest: NonNegativeCentsSchema,
  scheduledPrincipal: NonNegativeCentsSchema,
  extraPrincipal: NonNegativeCentsSchema,
  payment: NonNegativeCentsSchema,
  endBalance: NonNegativeCentsSchema,
  cumulativeInterest: NonNegativeCentsSchema,
});
export type DebtScheduleRow = z.infer<typeof DebtScheduleRowSchema>;

/**
 * The DebtSchedule of one Debt: one row per Period until payoff or the Horizon, plus totals.
 * `periodsToPayoff` is the number of Periods until the balance is 0 (0 for a zero balance), or
 * `null` when the Debt is not paid off within the Horizon.
 */
export const DebtScheduleSchema = z.object({
  rows: z.array(DebtScheduleRowSchema).max(MAX_HORIZON_PERIODS),
  totalInterest: NonNegativeCentsSchema,
  totalPaid: NonNegativeCentsSchema,
  periodsToPayoff: z.int().min(0).max(MAX_HORIZON_PERIODS).nullable(),
});
export type DebtSchedule = z.infer<typeof DebtScheduleSchema>;
