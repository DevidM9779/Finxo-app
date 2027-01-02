import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { cents } from '@/engine/money';
import {
  amountFormSchema,
  amountFormValues,
  extraPaymentFormSchema,
  extraPaymentFormValues,
  type AmountFormValues,
  type ExtraPaymentFormValues,
} from '@/features/scenarios/changeForms';
import { testId } from '@/schemas/__fixtures__/profile';
import type { Change } from '@/schemas/scenario';

const [id, target] = [testId(1), testId(2)];
const startMonth = '2026-12';

const period = fc.integer({ min: 0, max: 599 });
const positive = fc.integer({ min: 1, max: 1_000_000_000 }).map(cents);
const nonNegative = fc.integer({ min: 0, max: 1_000_000_000 }).map(cents);

const extraChange: fc.Arbitrary<Extract<Change, { kind: 'extra-payment' }>> = fc
  .oneof(
    fc.record({ kind: fc.constant('lump-sum' as const), amount: positive, atPeriod: period }),
    fc
      .record({ amount: positive, a: period, b: fc.option(period, { nil: undefined }) })
      .map(({ amount, a, b }) => ({
        kind: 'recurring' as const,
        amount,
        fromPeriod: b === undefined ? a : Math.min(a, b),
        ...(b !== undefined && { untilPeriod: Math.max(a, b) }),
      })),
  )
  .map((extraPayment) => ({ id, kind: 'extra-payment' as const, debtId: target, extraPayment }));

const amountChange: fc.Arbitrary<Exclude<Change, { kind: 'extra-payment' }>> = fc.oneof(
  fc.record({
    id: fc.constant(id),
    kind: fc.constant('expense-amount' as const),
    expenseId: fc.constant(target),
    fromPeriod: period,
    monthlyAmount: nonNegative,
  }),
  fc.record({
    id: fc.constant(id),
    kind: fc.constant('contribution-amount' as const),
    accountId: fc.constant(target),
    fromPeriod: period,
    monthlyContribution: nonNegative,
  }),
);

describe('the round trip of a Change', () => {
  it('gives back every ExtraPayment', () => {
    fc.assert(
      fc.property(
        extraChange,
        fc.constantFrom('2026-12', '2000-01', '2040-07'),
        (change, start) => {
          const values = extraPaymentFormValues(start, change);
          expect(extraPaymentFormSchema(id, start).parse(values)).toEqual(change);
        },
      ),
    );
  });

  it('gives back every new amount', () => {
    fc.assert(
      fc.property(
        amountChange,
        fc.constantFrom('2026-12', '2000-01', '2040-07'),
        (change, start) => {
          const values = amountFormValues(start, change);
          expect(amountFormSchema(change.kind, id, start).parse(values)).toEqual(change);
        },
      ),
    );
  });
});

const extra = (values: Partial<ExtraPaymentFormValues>) =>
  extraPaymentFormSchema(id, startMonth).safeParse({
    ...extraPaymentFormValues(startMonth, undefined, target),
    amount: '200',
    ...values,
  });
const amount = (values: Partial<AmountFormValues>) =>
  amountFormSchema('expense-amount', id, startMonth).safeParse({
    ...amountFormValues(startMonth, undefined, target),
    amount: '300',
    ...values,
  });
const messages = (result: ReturnType<typeof extra>) =>
  result.error?.issues.map(({ path, message }) => `${path.join('.')}: ${message}`);

const range = 'Choose a month from December 2026 to November 2076.';

describe('the values of the forms', () => {
  it('starts "From the start", monthly, until the Debt is paid off', () => {
    expect(extra({}).data).toEqual({
      id,
      kind: 'extra-payment',
      debtId: target,
      extraPayment: { kind: 'recurring', amount: 20_000, fromPeriod: 0 },
    });
    expect(extra({}).data).not.toHaveProperty('extraPayment.untilPeriod');
    // Month fields that don't apply are ignored.
    expect(extra({ start: 'now', startYear: 'abc', end: 'payoff', endYear: '1' }).success).toBe(
      true,
    );
  });

  it('asks for an ExtraPayment above 0 (EC-2)', () => {
    for (const typed of ['0', '', '-5']) {
      expect(messages(extra({ amount: typed }))).toEqual(['amount: Enter an amount above $0.']);
    }
    expect(messages(extra({ amount: 'abc' }))).toEqual([
      'amount: Enter a dollar amount like 1,250 or 1250.50.',
    ]);
  });

  it('allows a new amount of 0 (EC-2)', () => {
    expect(amount({ amount: '0' }).data).toMatchObject({ monthlyAmount: 0, fromPeriod: 0 });
    expect(messages(amount({ amount: '-1' }))).toEqual(['amount: Amount must be zero or more.']);
  });

  it('asks which item', () => {
    expect(messages(extra({ debtId: '' }))).toEqual(['debtId: Choose a debt.']);
    expect(messages(amount({ targetId: '' }))).toEqual(['targetId: Choose an expense.']);
    expect(
      amountFormSchema('contribution-amount', id, startMonth).safeParse({
        ...amountFormValues(startMonth),
        amount: '1',
      }).error?.issues[0]?.message,
    ).toBe('Choose an account.');
  });

  it('takes months from the Start month to 599 Periods later (EC-6)', () => {
    const later = (startFieldMonth: string, startYear: string) =>
      amount({ start: 'later', startMonth: startFieldMonth, startYear });
    expect(later('12', '2026').data).toMatchObject({ fromPeriod: 0 });
    expect(later('11', '2076').data).toMatchObject({ fromPeriod: 599 });
    for (const [month, year] of [
      ['11', '2026'],
      ['12', '2076'],
      ['', '2030'],
      ['01', ''],
      ['01', '30'],
      ['01', '2030.5'],
    ] as const) {
      expect(messages(later(month, year))).toEqual([`startYear: ${range}`]);
    }
  });

  it('refuses a last month before the first one (EC-6)', () => {
    const values = {
      start: 'later',
      startMonth: '03',
      startYear: '2028',
      end: 'month',
      endYear: '2028',
    } as const;
    expect(messages(extra({ ...values, endMonth: '02' }))).toEqual([
      'endYear: The last month must not be before the first month.',
    ]);
    expect(extra({ ...values, endMonth: '03' }).data).toMatchObject({
      extraPayment: { fromPeriod: 15, untilPeriod: 15 },
    });
  });

  it('stores a one-time ExtraPayment in its month, without an end', () => {
    expect(
      extra({ frequency: 'once', start: 'later', startMonth: '03', startYear: '2027' }).data,
    ).toMatchObject({ extraPayment: { kind: 'lump-sum', amount: 20_000, atPeriod: 3 } });
  });
});
