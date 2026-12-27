import { z } from 'zod';

import { centsToDollarString } from '@/engine/money';
import { choiceInput, optionalNameInput } from '@/features/items/inputs';
import { dollarInput } from '@/lib/dollarInput';
import { EXPENSE_CATEGORY_NAMES } from '@/lib/itemNames';
import { ItemNameSchema } from '@/schemas/item';
import {
  AssetSchema,
  ExpenseCategorySchema,
  ExpenseSchema,
  OtherIncomeSchema,
  ProfileEarnerSchema,
  type Asset,
  type Expense,
  type ExpenseCategory,
  type OtherIncome,
  type ProfileEarner,
} from '@/schemas/profileItems';

/**
 * The forms of the items with only a few fields. Each has a schema that turns the typed strings into
 * a valid item with the given id, and a function that turns an item into form values. Sending an item
 * through both gives it back unchanged (AC-6). Without an item, the form starts empty.
 */

export const earnerFormSchema = (id: string) =>
  z
    .object({
      name: ItemNameSchema,
      grossMonthlyIncome: dollarInput,
      benefitPremiums: dollarInput,
    })
    .transform((fields) => ({ id, ...fields }))
    .pipe(ProfileEarnerSchema);
export type EarnerFormValues = z.input<ReturnType<typeof earnerFormSchema>>;

export function earnerFormValues(earner?: ProfileEarner): EarnerFormValues {
  return {
    name: earner?.name ?? '',
    grossMonthlyIncome: earner ? centsToDollarString(earner.grossMonthlyIncome) : '',
    benefitPremiums: earner ? centsToDollarString(earner.benefitPremiums) : '',
  };
}

export const otherIncomeFormSchema = (id: string) =>
  z
    .object({ name: ItemNameSchema, monthlyAmount: dollarInput })
    .transform((fields) => ({ id, ...fields }))
    .pipe(OtherIncomeSchema);
export type OtherIncomeFormValues = z.input<ReturnType<typeof otherIncomeFormSchema>>;

export function otherIncomeFormValues(income?: OtherIncome): OtherIncomeFormValues {
  return {
    name: income?.name ?? '',
    monthlyAmount: income ? centsToDollarString(income.monthlyAmount) : '',
  };
}

export const expenseFormSchema = (id: string) =>
  z
    .object({
      category: choiceInput(ExpenseCategorySchema),
      name: optionalNameInput,
      monthlyAmount: dollarInput,
    })
    .transform(({ name, category, monthlyAmount }) => ({
      id,
      name: name || EXPENSE_CATEGORY_NAMES[category],
      category,
      monthlyAmount,
    }))
    .pipe(ExpenseSchema);
export type ExpenseFormValues = z.input<ReturnType<typeof expenseFormSchema>>;

/** `category` is the one a new Expense starts with, if it is already known. */
export function expenseFormValues(
  expense?: Expense,
  category?: ExpenseCategory,
): ExpenseFormValues {
  return {
    category: expense?.category ?? category ?? '',
    name: expense?.name ?? '',
    monthlyAmount: expense ? centsToDollarString(expense.monthlyAmount) : '',
  };
}

export const assetFormSchema = (id: string) =>
  z
    .object({
      name: ItemNameSchema,
      marketValue: dollarInput,
      /** The id of the linked Debt. Empty means none. */
      debtId: z.string(),
    })
    .transform(({ debtId, ...fields }) => ({ id, ...fields, ...(debtId !== '' && { debtId }) }))
    .pipe(AssetSchema);
export type AssetFormValues = z.input<ReturnType<typeof assetFormSchema>>;

export function assetFormValues(asset?: Asset): AssetFormValues {
  return {
    name: asset?.name ?? '',
    marketValue: asset ? centsToDollarString(asset.marketValue) : '',
    debtId: asset?.debtId ?? '',
  };
}
