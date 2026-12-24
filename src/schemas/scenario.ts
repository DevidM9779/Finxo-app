import { z } from 'zod';

import { ExtraPaymentSchema } from '@/schemas/debt';
import { ItemIdSchema, ItemNameSchema } from '@/schemas/item';
import { NonNegativeCentsSchema } from '@/schemas/money';
import { PeriodSchema } from '@/schemas/period';

/**
 * Schemas for Scenarios (spec 004, ADR 0020). Glossary terms: Change, ExtraPayment, Scenario.
 * Amounts are Cents, time is Periods. Whether a Change's target exists is checked by
 * `FinancialProfileSchema`.
 */

/** The most Changes one Scenario can hold. */
export const MAX_CHANGES = 50;

/**
 * One user edit, applied from a given Period:
 * - `extra-payment`: an ExtraPayment on a Debt. Several on one Debt add up.
 * - `expense-amount`: a new monthly amount for an Expense.
 * - `contribution-amount`: a new monthly contribution for an Account.
 * New amounts are in the Start month's dollars, like the amounts they replace. 0 means it stops.
 */
export const ChangeSchema = z.discriminatedUnion('kind', [
  z.object({
    id: ItemIdSchema,
    kind: z.literal('extra-payment'),
    debtId: ItemIdSchema,
    extraPayment: ExtraPaymentSchema,
  }),
  z.object({
    id: ItemIdSchema,
    kind: z.literal('expense-amount'),
    expenseId: ItemIdSchema,
    fromPeriod: PeriodSchema,
    monthlyAmount: NonNegativeCentsSchema,
  }),
  z.object({
    id: ItemIdSchema,
    kind: z.literal('contribution-amount'),
    accountId: ItemIdSchema,
    fromPeriod: PeriodSchema,
    monthlyContribution: NonNegativeCentsSchema,
  }),
]);
export type Change = z.infer<typeof ChangeSchema>;

/** The id of the Debt, Expense or Account that a Change applies to. */
export function changeTargetId(change: Change): string {
  switch (change.kind) {
    case 'extra-payment':
      return change.debtId;
    case 'expense-amount':
      return change.expenseId;
    case 'contribution-amount':
      return change.accountId;
  }
}

/**
 * A named set of Changes. Two Changes can't set the same amount from the same Period, because it
 * would be unclear which one counts.
 */
export const ScenarioSchema = z.object({
  id: ItemIdSchema,
  name: ItemNameSchema,
  changes: z
    .array(ChangeSchema)
    .max(MAX_CHANGES, {
      error: `A scenario can have at most ${String(MAX_CHANGES)} changes.`,
    })
    .superRefine((changes, ctx) => {
      const seen = new Set<string>();
      changes.forEach((change, index) => {
        if (change.kind === 'extra-payment') {
          return;
        }
        const key = `${change.kind} ${changeTargetId(change)} ${String(change.fromPeriod)}`;
        if (seen.has(key)) {
          ctx.addIssue({
            code: 'custom',
            message: 'Another change already sets this amount from the same month.',
            path: [index],
          });
        }
        seen.add(key);
      });
    }),
});
export type Scenario = z.infer<typeof ScenarioSchema>;
