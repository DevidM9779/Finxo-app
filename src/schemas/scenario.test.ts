import { describe, expect, it } from 'vitest';

import { ChangeSchema, MAX_CHANGES, ScenarioSchema } from '@/schemas/scenario';

/** The n-th test id: a valid UUID. */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const TARGET = id(901);
const OTHER_TARGET = id(902);

/** One valid Change of each kind; tests override single fields. */
const extraPayment = {
  id: id(1),
  kind: 'extra-payment',
  debtId: TARGET,
  extraPayment: { kind: 'recurring', amount: 20_000, fromPeriod: 0 },
};
const expenseAmount = {
  id: id(2),
  kind: 'expense-amount',
  expenseId: TARGET,
  fromPeriod: 1,
  monthlyAmount: 30_000,
};
const contributionAmount = {
  id: id(3),
  kind: 'contribution-amount',
  accountId: TARGET,
  fromPeriod: 12,
  monthlyContribution: 65_000,
};

const scenario = (changes: unknown[]) => ({ id: id(900), name: 'Debt-free sooner', changes });
const accepts = (changes: unknown[]) => ScenarioSchema.safeParse(scenario(changes)).success;

describe('ChangeSchema', () => {
  it.each([
    ['extra-payment', extraPayment],
    ['expense-amount', expenseAmount],
    ['contribution-amount', contributionAmount],
  ])('accepts %s (AC-9)', (_kind, change) => {
    expect(ChangeSchema.parse(change)).toEqual(change);
  });

  it.each([
    ['an unknown kind', { ...expenseAmount, kind: 'income-amount' }],
    ['a missing target', { ...expenseAmount, expenseId: undefined }],
    ['a target that is not a UUID', { ...contributionAmount, accountId: '401k' }],
    ['a negative amount', { ...expenseAmount, monthlyAmount: -1 }],
    ['a fractional contribution', { ...contributionAmount, monthlyContribution: 0.5 }],
    [
      'an ExtraPayment of 0',
      { ...extraPayment, extraPayment: { ...extraPayment.extraPayment, amount: 0 } },
    ],
  ])('rejects %s', (_label, change) => {
    expect(ChangeSchema.safeParse(change).success).toBe(false);
  });

  it('accepts a new amount of 0: the Expense or contribution stops', () => {
    expect(ChangeSchema.safeParse({ ...expenseAmount, monthlyAmount: 0 }).success).toBe(true);
    expect(ChangeSchema.safeParse({ ...contributionAmount, monthlyContribution: 0 }).success).toBe(
      true,
    );
  });

  it.each([expenseAmount, contributionAmount])(
    '$kind applies from Period 0 to 599 (AC-9)',
    (change) => {
      const from = (fromPeriod: number) =>
        ChangeSchema.safeParse({ ...change, fromPeriod }).success;
      expect([-1, 0, 599, 600].map(from)).toEqual([false, true, true, false]);
    },
  );
});

describe('ScenarioSchema', () => {
  it('accepts a mix of Changes, in order', () => {
    const mixed = scenario([extraPayment, expenseAmount, contributionAmount]);
    expect(ScenarioSchema.parse(mixed)).toEqual(mixed);
  });

  it('accepts 0 to 50 Changes and nothing beyond (AC-4)', () => {
    expect(MAX_CHANGES).toBe(50);
    const many = (count: number) =>
      accepts(Array.from({ length: count }, (_, i) => ({ ...extraPayment, id: id(i) })));
    expect([0, 50, 51].map(many)).toEqual([true, true, false]);
  });

  it.each([
    ['expense-amount', expenseAmount, { expenseId: OTHER_TARGET }],
    ['contribution-amount', contributionAmount, { accountId: OTHER_TARGET }],
  ])('%s: one Change per target and Period (EC-10)', (_kind, change, otherTarget) => {
    const second = { ...change, id: id(4) };
    const result = ScenarioSchema.safeParse(scenario([change, second]));
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['changes', 1]]);
    expect(accepts([change, { ...second, fromPeriod: 100 }])).toBe(true);
    expect(accepts([change, { ...second, ...otherTarget }])).toBe(true);
  });

  it('accepts several ExtraPayments on one Debt from the same Period (EC-10)', () => {
    expect(accepts([extraPayment, { ...extraPayment, id: id(4) }])).toBe(true);
  });
});
