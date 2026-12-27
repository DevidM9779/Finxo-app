import { describe, expect, it } from 'vitest';

import {
  ACCOUNT_TYPE_NAMES,
  DEBT_TYPE_NAMES,
  debtTypeOf,
  EXPENSE_CATEGORY_NAMES,
  FILING_STATUS_NAMES,
} from '@/lib/itemNames';
import { sampleProfile } from '@/schemas/__fixtures__/profile';
import { AccountTypeSchema } from '@/schemas/account';
import { ExpenseCategorySchema } from '@/schemas/profileItems';
import { FilingStatusSchema } from '@/schemas/tax';

describe('the names of items', () => {
  it('names every AccountType', () => {
    expect(AccountTypeSchema.options.map((type) => ACCOUNT_TYPE_NAMES[type])).toEqual([
      '401(k)',
      'Roth 401(k)',
      'Traditional IRA',
      'Roth IRA',
      'HSA',
      'Brokerage',
      'Savings',
    ]);
  });

  it('names every type of Debt, in the order of the form', () => {
    expect(Object.values(DEBT_TYPE_NAMES)).toEqual([
      'Credit card',
      'Mortgage',
      'Auto loan',
      'Student loan',
    ]);
    expect(sampleProfile.debts.map((debt) => DEBT_TYPE_NAMES[debtTypeOf(debt)])).toEqual([
      'Mortgage',
      'Credit card',
    ]);
  });

  it('names every ExpenseCategory', () => {
    expect(ExpenseCategorySchema.options.map((c) => EXPENSE_CATEGORY_NAMES[c])).toEqual([
      'Housing',
      'Utilities',
      'Groceries',
      'Dining',
      'Transportation',
      'Healthcare',
      'Insurance',
      'Childcare',
      'Subscriptions',
      'Other',
    ]);
  });

  it('names every FilingStatus', () => {
    expect(FilingStatusSchema.options.map((status) => FILING_STATUS_NAMES[status])).toEqual([
      'Single',
      'Married filing jointly',
      'Married filing separately',
      'Head of household',
    ]);
  });
});
