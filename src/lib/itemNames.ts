import type { AccountType } from '@/schemas/account';
import type { Debt, LoanType } from '@/schemas/debt';
import type { ExpenseCategory } from '@/schemas/profileItems';
import type { FilingStatus } from '@/schemas/tax';

/** The words for the kinds of items in a FinancialProfile. The schemas hold no copy themselves. */

export const EXPENSE_CATEGORY_NAMES: Record<ExpenseCategory, string> = {
  housing: 'Housing',
  utilities: 'Utilities',
  groceries: 'Groceries',
  dining: 'Dining',
  transportation: 'Transportation',
  healthcare: 'Healthcare',
  insurance: 'Insurance',
  childcare: 'Childcare',
  subscriptions: 'Subscriptions',
  other: 'Other',
};

export const FILING_STATUS_NAMES: Record<FilingStatus, string> = {
  single: 'Single',
  'married-filing-jointly': 'Married filing jointly',
  'married-filing-separately': 'Married filing separately',
  'head-of-household': 'Head of household',
};

/** The cash savings pot that a Projection uses when there is no SpareCashAccount. */
export const SIMULATED_POT_NAME = 'Cash savings (simulated)';

export const ACCOUNT_TYPE_NAMES: Record<AccountType, string> = {
  '401k': '401(k)',
  'roth-401k': 'Roth 401(k)',
  ira: 'Traditional IRA',
  'roth-ira': 'Roth IRA',
  hsa: 'HSA',
  brokerage: 'Brokerage',
  savings: 'Savings',
};

/** What a user calls the type of a Debt: a `revolving` one is a card, the others have a LoanType. */
export type DebtType = 'credit-card' | LoanType;

export const DEBT_TYPE_NAMES: Record<DebtType, string> = {
  'credit-card': 'Credit card',
  mortgage: 'Mortgage',
  auto: 'Auto loan',
  student: 'Student loan',
};

export function debtTypeOf(debt: Debt): DebtType {
  return debt.form === 'revolving' ? 'credit-card' : debt.loanType;
}
