import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import {
  assetFormSchema,
  assetFormValues,
  earnerFormSchema,
  earnerFormValues,
  expenseFormSchema,
  expenseFormValues,
  otherIncomeFormSchema,
  otherIncomeFormValues,
} from '@/features/items/simpleForms';
import { sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';

const id = testId(50);

/** Every problem as "field: message", or `[]` when the values are accepted. */
const problems = (schema: z.ZodType, values: unknown) =>
  schema
    .safeParse(values)
    .error?.issues.map(({ path, message }) => `${path.join('.')}: ${message}`) ?? [];

describe('item → form → item (AC-6)', () => {
  it('gives back every Earner, OtherIncome, Expense and Asset unchanged', () => {
    fc.assert(
      fc.property(profileArbitrary(), ({ earners, otherIncomes, expenses, assets }) => {
        for (const item of earners) {
          expect(earnerFormSchema(item.id).parse(earnerFormValues(item))).toStrictEqual(item);
        }
        for (const item of otherIncomes) {
          expect(otherIncomeFormSchema(item.id).parse(otherIncomeFormValues(item))).toStrictEqual(
            item,
          );
        }
        for (const item of expenses) {
          expect(expenseFormSchema(item.id).parse(expenseFormValues(item))).toStrictEqual(item);
        }
        for (const item of assets) {
          expect(assetFormSchema(item.id).parse(assetFormValues(item))).toStrictEqual(item);
        }
      }),
    );
  });

  it('writes amounts as dollars', () => {
    const [you] = sampleProfile.earners;
    expect(earnerFormValues(you)).toEqual({
      name: 'You',
      grossMonthlyIncome: '8000.00',
      benefitPremiums: '50.00',
    });
  });
});

describe('a new item (AC-4)', () => {
  it('starts empty', () => {
    expect(earnerFormValues()).toEqual({ name: '', grossMonthlyIncome: '', benefitPremiums: '' });
    expect(otherIncomeFormValues()).toEqual({ name: '', monthlyAmount: '' });
    expect(expenseFormValues()).toEqual({ category: '', name: '', monthlyAmount: '' });
    expect(assetFormValues()).toEqual({ name: '', marketValue: '', debtId: '' });
  });

  it('needs every field, except the name of an Expense', () => {
    const amount = 'Enter an amount (it can be 0).';
    expect(problems(earnerFormSchema(id), earnerFormValues())).toEqual([
      'name: Enter a name.',
      `grossMonthlyIncome: ${amount}`,
      `benefitPremiums: ${amount}`,
    ]);
    expect(problems(otherIncomeFormSchema(id), otherIncomeFormValues())).toEqual([
      'name: Enter a name.',
      `monthlyAmount: ${amount}`,
    ]);
    expect(problems(expenseFormSchema(id), expenseFormValues())).toEqual([
      'category: Choose one.',
      `monthlyAmount: ${amount}`,
    ]);
    expect(problems(assetFormSchema(id), assetFormValues())).toEqual([
      'name: Enter a name.',
      `marketValue: ${amount}`,
    ]);
  });

  it('refuses a negative amount, next to its field', () => {
    expect(problems(otherIncomeFormSchema(id), { name: 'Side job', monthlyAmount: '-5' })).toEqual([
      'monthlyAmount: Amount must be zero or more.',
    ]);
  });

  it('stores no link for an Asset without a Debt', () => {
    const asset = assetFormSchema(id).parse({ name: 'Car', marketValue: '18000', debtId: '' });
    expect(asset).toStrictEqual({ id, name: 'Car', marketValue: 1_800_000 });
  });
});

describe('names (AC-7, EC-10)', () => {
  const expense = (name: string) => ({ category: 'groceries', name, monthlyAmount: '600' });

  it.each(['', '   '])('stores the category for an Expense named "%s"', (name) => {
    expect(expenseFormSchema(id).parse(expense(name)).name).toBe('Groceries');
  });

  it('trims spaces, and keeps markup as plain text', () => {
    expect(expenseFormSchema(id).parse(expense('  Food  ')).name).toBe('Food');
    expect(expenseFormSchema(id).parse(expense('<b>Rent</b>')).name).toBe('<b>Rent</b>');
  });

  it('accepts 60 characters and refuses 61', () => {
    expect(problems(expenseFormSchema(id), expense('x'.repeat(60)))).toEqual([]);
    expect(problems(expenseFormSchema(id), expense('x'.repeat(61)))).toEqual([
      'name: Name can be at most 60 characters.',
    ]);
    const income = { name: 'x'.repeat(61), monthlyAmount: '1' };
    expect(problems(otherIncomeFormSchema(id), income)).toEqual([
      'name: Name can be at most 60 characters.',
    ]);
  });
});
