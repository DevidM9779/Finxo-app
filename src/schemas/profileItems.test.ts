import { describe, expect, it } from 'vitest';

import {
  AssetSchema,
  ExpenseCategorySchema,
  ExpenseSchema,
  OtherIncomeSchema,
  preTaxKind,
  ProfileAccountSchema,
  ProfileDebtSchema,
  ProfileEarnerSchema,
} from '@/schemas/profileItems';

const ID = '00000000-0000-4000-8000-000000000001';
const LINKED_ID = '00000000-0000-4000-8000-000000000002';

/** Valid items; tests override single fields. */
const earner = { id: ID, name: 'You', grossMonthlyIncome: 800_000, benefitPremiums: 5_000 };
const otherIncome = { id: ID, name: 'Rental income', monthlyAmount: 40_000 };
const expense = { id: ID, name: 'Groceries', category: 'groceries', monthlyAmount: 60_000 };
const asset = { id: ID, name: 'Home', marketValue: 32_500_000, debtId: LINKED_ID };
const card = {
  id: ID,
  name: 'Credit card',
  form: 'revolving',
  balance: 500_000,
  aprBps: 2_400,
  paymentPlan: { kind: 'minimum' },
};
const mortgage = {
  id: ID,
  name: 'Home loan',
  form: 'amortized',
  loanType: 'mortgage',
  balance: 20_000_000,
  aprBps: 600,
  paymentTerms: { kind: 'term', remainingTermMonths: 360 },
};
const account = {
  id: ID,
  name: 'Savings',
  type: 'savings',
  balance: 1_000_000,
  monthlyContribution: 20_000,
  allocation: { stocksBps: 0, bondsBps: 0, cashBps: 10_000 },
};

const items = [
  ['ProfileEarnerSchema', ProfileEarnerSchema, earner],
  ['OtherIncomeSchema', OtherIncomeSchema, otherIncome],
  ['ExpenseSchema', ExpenseSchema, expense],
  ['ProfileDebtSchema (revolving)', ProfileDebtSchema, card],
  ['ProfileDebtSchema (amortized)', ProfileDebtSchema, mortgage],
  ['ProfileAccountSchema', ProfileAccountSchema, account],
  ['AssetSchema', AssetSchema, asset],
] as const;

describe('every profile item', () => {
  it.each(items)('%s keeps all of its fields', (_label, schema, item) => {
    expect(schema.parse(item)).toEqual(item);
  });

  it.each(items)('%s needs a UUID and a name (AC-3)', (_label, schema, item) => {
    expect(schema.safeParse({ ...item, id: '1' }).success).toBe(false);
    expect(schema.safeParse({ ...item, name: ' ' }).success).toBe(false);
  });
});

describe('amounts (AC-3, EC-2)', () => {
  it.each([
    ['grossMonthlyIncome', ProfileEarnerSchema, earner],
    ['benefitPremiums', ProfileEarnerSchema, earner],
    ['monthlyAmount', OtherIncomeSchema, otherIncome],
    ['monthlyAmount', ExpenseSchema, expense],
    ['marketValue', AssetSchema, asset],
  ] as const)('%s is a non-negative Cents amount', (field, schema, item) => {
    const accepts = (amount: unknown) => schema.safeParse({ ...item, [field]: amount }).success;
    expect([0, Number.MAX_SAFE_INTEGER].map(accepts)).toEqual([true, true]);
    expect([-1, 1.5, '100', 2 ** 53, null, undefined].map(accepts)).toEqual(
      Array.from({ length: 6 }, () => false),
    );
  });
});

describe('ExpenseCategorySchema', () => {
  it('has exactly the 10 ExpenseCategories (AC-3)', () => {
    expect(ExpenseCategorySchema.options).toEqual([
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
  });

  it('rejects an unknown category', () => {
    expect(ExpenseSchema.safeParse({ ...expense, category: 'rent' }).success).toBe(false);
  });
});

describe('ProfileDebtSchema', () => {
  it('still rejects an amortized payment that does not cover the interest (spec 002)', () => {
    const withPayment = (monthlyPayment: number) =>
      ProfileDebtSchema.safeParse({
        ...mortgage,
        paymentTerms: { kind: 'payment', monthlyPayment },
      });
    // 20,000,000 at 600 bps: the first Period's interest is 100,000.
    expect(withPayment(100_001).success).toBe(true);
    expect(withPayment(100_000).error?.issues.map((issue) => issue.path)).toEqual([
      ['paymentTerms', 'monthlyPayment'],
    ]);
  });
});

describe('ProfileAccountSchema', () => {
  const accepts = (type: string, link: { earnerId?: string }) =>
    ProfileAccountSchema.safeParse({ ...account, type, ...link }).success;

  it.each([
    ['401k', false, true],
    ['roth-401k', false, true],
    ['hsa', true, true],
    ['ira', true, false],
    ['roth-ira', true, false],
    ['brokerage', true, false],
    ['savings', true, false],
  ])('%s: valid without an earnerId: %s, with one: %s (AC-7)', (type, without, withLink) => {
    expect(accepts(type, {})).toBe(without);
    expect(accepts(type, { earnerId: LINKED_ID })).toBe(withLink);
  });

  it('points at earnerId when the link is wrong (AC-7)', () => {
    const issuesOf = (item: object) =>
      ProfileAccountSchema.safeParse(item).error?.issues.map((issue) => issue.path);
    expect(issuesOf({ ...account, type: '401k' })).toEqual([['earnerId']]);
    expect(issuesOf({ ...account, earnerId: LINKED_ID })).toEqual([['earnerId']]);
  });

  it('still allows an EmployerMatch only on 401(k) Accounts (spec 003)', () => {
    const employerMatch = { tiers: [{ matchRateBps: 5_000, payShareBps: 600 }] };
    const matched = { ...account, employerMatch };
    expect(ProfileAccountSchema.safeParse({ ...matched, type: 'ira' }).success).toBe(false);
    expect(
      ProfileAccountSchema.safeParse({ ...matched, type: '401k', earnerId: LINKED_ID }).success,
    ).toBe(true);
  });
});

describe('AssetSchema', () => {
  it('may have no linked Debt', () => {
    const car = { id: ID, name: 'Car', marketValue: 1_800_000 };
    expect(AssetSchema.parse(car)).toEqual(car);
  });
});

describe('preTaxKind (AC-8, EC-4)', () => {
  it.each([
    ['401k', LINKED_ID, 'retirement'],
    ['roth-401k', LINKED_ID, null],
    ['hsa', LINKED_ID, 'cafeteria'],
    ['hsa', undefined, null],
    ['ira', undefined, null],
    ['roth-ira', undefined, null],
    ['brokerage', undefined, null],
    ['savings', undefined, null],
  ] as const)('%s with earnerId %s is %s', (type, earnerId, kind) => {
    expect(preTaxKind({ type, earnerId })).toBe(kind);
  });
});
