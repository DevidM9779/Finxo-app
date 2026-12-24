import { z } from 'zod';

import { AccountSchema } from '@/schemas/account';
import { AmortizedDebtSchema, RevolvingDebtSchema } from '@/schemas/debt';
import { ItemIdSchema, ItemNameSchema } from '@/schemas/item';
import { NonNegativeCentsSchema } from '@/schemas/money';

/**
 * The items a FinancialProfile is made of (spec 004, ADR 0020).
 * Glossary terms: Earner, OtherIncome, Expense, ExpenseCategory, Debt, Account, Asset,
 * PreTaxDeduction. Amounts are Cents per month, or Cents for balances and market values.
 * Whether a link points to an existing item is checked by `FinancialProfileSchema`.
 */

/**
 * An Earner as stored in the profile. The PreTaxDeductions that the tax estimate needs are derived:
 * 401(k) and payroll HSA contributions live on the Account, so only `benefitPremiums` (pre-tax
 * benefit premiums) are stored here.
 */
export const ProfileEarnerSchema = z.object({
  id: ItemIdSchema,
  name: ItemNameSchema,
  grossMonthlyIncome: NonNegativeCentsSchema,
  benefitPremiums: NonNegativeCentsSchema,
});
export type ProfileEarner = z.infer<typeof ProfileEarnerSchema>;

/** Monthly income that isn't an Earner's pay, entered after tax. */
export const OtherIncomeSchema = z.object({
  id: ItemIdSchema,
  name: ItemNameSchema,
  monthlyAmount: NonNegativeCentsSchema,
});
export type OtherIncome = z.infer<typeof OtherIncomeSchema>;

/** The kind of an Expense. */
export const ExpenseCategorySchema = z.enum([
  'housing',
  'utilities',
  'groceries',
  'dining',
  'transportation',
  'healthcare',
  'insurance',
  'childcare',
  'subscriptions',
  'other',
]);
export type ExpenseCategory = z.infer<typeof ExpenseCategorySchema>;

/** Money spent every month. */
export const ExpenseSchema = z.object({
  id: ItemIdSchema,
  name: ItemNameSchema,
  category: ExpenseCategorySchema,
  monthlyAmount: NonNegativeCentsSchema,
});
export type Expense = z.infer<typeof ExpenseSchema>;

/** A Debt with an id and a name. Every rule of `DebtSchema` still applies. */
export const ProfileDebtSchema = z.discriminatedUnion('form', [
  RevolvingDebtSchema.extend({ id: ItemIdSchema, name: ItemNameSchema }),
  AmortizedDebtSchema.extend({ id: ItemIdSchema, name: ItemNameSchema }),
]);
export type ProfileDebt = z.infer<typeof ProfileDebtSchema>;

/**
 * An Account with an id, a name and the Earner whose paycheck funds it (`earnerId`).
 * A 401(k) always needs one. An HSA has one only when it is funded through payroll. Other Accounts
 * are funded from Take-home pay and have none. Every rule of `AccountSchema` still applies.
 */
export const ProfileAccountSchema = AccountSchema.extend({
  id: ItemIdSchema,
  name: ItemNameSchema,
  earnerId: ItemIdSchema.optional(),
})
  .refine(
    ({ type, earnerId }) => earnerId !== undefined || (type !== '401k' && type !== 'roth-401k'),
    { error: 'A 401(k) needs the earner whose paycheck funds it.', path: ['earnerId'] },
  )
  .refine(
    ({ type, earnerId }) =>
      earnerId === undefined || type === '401k' || type === 'roth-401k' || type === 'hsa',
    { error: 'Only a 401(k) or an HSA can be funded from a paycheck.', path: ['earnerId'] },
  );
export type ProfileAccount = z.infer<typeof ProfileAccountSchema>;

/** Something owned, at its current market value, optionally linked to the Debt that financed it. */
export const AssetSchema = z.object({
  id: ItemIdSchema,
  name: ItemNameSchema,
  marketValue: NonNegativeCentsSchema,
  debtId: ItemIdSchema.optional(),
});
export type Asset = z.infer<typeof AssetSchema>;

/**
 * Which PreTaxDeduction an Account's contribution is, or `null` when it is made after tax.
 * The one place that decides this: `FinancialProfileSchema` checks it against gross pay, and the
 * engine derives the TaxInput from it.
 */
export function preTaxKind({
  type,
  earnerId,
}: Pick<ProfileAccount, 'type' | 'earnerId'>): 'retirement' | 'cafeteria' | null {
  if (type === '401k') {
    return 'retirement';
  }
  return type === 'hsa' && earnerId !== undefined ? 'cafeteria' : null;
}
