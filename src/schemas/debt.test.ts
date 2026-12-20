import { describe, expect, it } from 'vitest';

import {
  AmortizedDebtSchema,
  DebtScheduleSchema,
  DebtSchema,
  DebtSimulationInputSchema,
  ExtraPaymentSchema,
  RevolvingDebtSchema,
} from '@/schemas/debt';

/** A valid revolving Debt (credit card) paying the MinimumPayment; tests override single fields. */
const card = {
  form: 'revolving',
  balance: 500_000,
  aprBps: 2_400,
  paymentPlan: { kind: 'minimum' },
};

/** A valid amortized Debt (30-year mortgage) described by its remaining term. */
const mortgage = {
  form: 'amortized',
  loanType: 'mortgage',
  balance: 20_000_000,
  aprBps: 600,
  paymentTerms: { kind: 'term', remainingTermMonths: 360 },
};

/** An amortized Debt described by its monthly payment instead of its term. */
const paymentLoan = (balance: number, aprBps: number, monthlyPayment: number) => ({
  ...mortgage,
  balance,
  aprBps,
  paymentTerms: { kind: 'payment', monthlyPayment },
});

describe('DebtSchema', () => {
  it('accepts a revolving and an amortized Debt', () => {
    expect(DebtSchema.parse(card)).toEqual(card);
    expect(DebtSchema.parse(mortgage)).toEqual(mortgage);
  });

  it.each([0, 9_999])('accepts aprBps %d', (aprBps) => {
    expect(DebtSchema.safeParse({ ...card, aprBps }).success).toBe(true);
    expect(DebtSchema.safeParse({ ...mortgage, aprBps }).success).toBe(true);
  });

  it.each([10_000, -1, 5.5])('rejects aprBps %d (EC-16)', (aprBps) => {
    expect(DebtSchema.safeParse({ ...card, aprBps }).success).toBe(false);
    expect(DebtSchema.safeParse({ ...mortgage, aprBps }).success).toBe(false);
  });

  it.each(['mortgage', 'auto', 'student'])('accepts LoanType %s', (loanType) => {
    expect(DebtSchema.safeParse({ ...mortgage, loanType }).success).toBe(true);
  });

  it('rejects an unknown LoanType or form', () => {
    expect(DebtSchema.safeParse({ ...mortgage, loanType: 'heloc' }).success).toBe(false);
    expect(DebtSchema.safeParse({ ...mortgage, form: 'installment' }).success).toBe(false);
  });

  it.each([
    ['negative', -1],
    ['fractional', 1.5],
    ['string', '500000'],
  ])('rejects a %s balance (EC-16)', (_label, balance) => {
    expect(DebtSchema.safeParse({ ...card, balance }).success).toBe(false);
    expect(DebtSchema.safeParse({ ...mortgage, balance }).success).toBe(false);
  });
});

describe('AmortizedDebtSchema paymentTerms', () => {
  it.each([1, 600])('accepts remainingTermMonths %d', (remainingTermMonths) => {
    const debt = { ...mortgage, paymentTerms: { kind: 'term', remainingTermMonths } };
    expect(AmortizedDebtSchema.safeParse(debt).success).toBe(true);
  });

  it.each([0, 601, 12.5])('rejects remainingTermMonths %d (EC-16)', (remainingTermMonths) => {
    const debt = { ...mortgage, paymentTerms: { kind: 'term', remainingTermMonths } };
    expect(AmortizedDebtSchema.safeParse(debt).success).toBe(false);
  });

  it('rejects an unknown paymentTerms kind', () => {
    const debt = { ...mortgage, paymentTerms: { kind: 'balloon', monthlyPayment: 150_000 } };
    expect(AmortizedDebtSchema.safeParse(debt).success).toBe(false);
  });

  it('rejects a monthlyPayment of 0 (EC-16)', () => {
    expect(AmortizedDebtSchema.safeParse(paymentLoan(0, 600, 0)).success).toBe(false);
  });

  it('rejects a payment that does not cover the first Period interest (AC-6, EC-9)', () => {
    const result = AmortizedDebtSchema.safeParse(paymentLoan(20_000_000, 600, 100_000));
    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ['paymentTerms', 'monthlyPayment'],
        message: "This payment doesn't cover the monthly interest.",
      }),
    ]);
  });

  it('accepts a payment one cent above the first Period interest (AC-6, G21)', () => {
    expect(AmortizedDebtSchema.safeParse(paymentLoan(20_000_000, 600, 100_001)).success).toBe(true);
  });

  it('compares with the rounded interest at an exact half-cent tie (EC-4, EC-9)', () => {
    // 150 × 1,200 / 120,000 = 1.5 → interest 2 (half away from zero).
    expect(AmortizedDebtSchema.safeParse(paymentLoan(150, 1_200, 2)).success).toBe(false);
    expect(AmortizedDebtSchema.safeParse(paymentLoan(150, 1_200, 3)).success).toBe(true);
  });

  it('accepts a zero balance with a payment of 1', () => {
    expect(AmortizedDebtSchema.safeParse(paymentLoan(0, 600, 1)).success).toBe(true);
  });

  it('accepts a payment loan at 0 bps', () => {
    expect(AmortizedDebtSchema.safeParse(paymentLoan(1_000_000, 0, 1)).success).toBe(true);
  });
});

describe('RevolvingDebtSchema paymentPlan', () => {
  it('accepts a fixed plan', () => {
    const debt = { ...card, paymentPlan: { kind: 'fixed', monthlyPayment: 30_000 } };
    expect(RevolvingDebtSchema.parse(debt)).toEqual(debt);
  });

  it('rejects a fixed monthlyPayment of 0 (EC-16)', () => {
    const debt = { ...card, paymentPlan: { kind: 'fixed', monthlyPayment: 0 } };
    expect(RevolvingDebtSchema.safeParse(debt).success).toBe(false);
  });

  it('rejects an unknown paymentPlan kind', () => {
    const debt = { ...card, paymentPlan: { kind: 'interest-only' } };
    expect(RevolvingDebtSchema.safeParse(debt).success).toBe(false);
  });
});

describe('ExtraPaymentSchema', () => {
  it('accepts a recurring ExtraPayment with untilPeriod equal to fromPeriod (EC-15)', () => {
    const extra = { kind: 'recurring', amount: 20_000, fromPeriod: 12, untilPeriod: 12 };
    expect(ExtraPaymentSchema.parse(extra)).toEqual(extra);
  });

  it('accepts a recurring ExtraPayment with no untilPeriod', () => {
    const extra = { kind: 'recurring', amount: 20_000, fromPeriod: 0 };
    expect(ExtraPaymentSchema.parse(extra)).toEqual(extra);
  });

  it('rejects a recurring ExtraPayment with untilPeriod before fromPeriod (EC-15)', () => {
    const result = ExtraPaymentSchema.safeParse({
      kind: 'recurring',
      amount: 20_000,
      fromPeriod: 12,
      untilPeriod: 11,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['untilPeriod']);
  });

  it('accepts a lump-sum ExtraPayment', () => {
    const extra = { kind: 'lump-sum', amount: 1_000_000, atPeriod: 12 };
    expect(ExtraPaymentSchema.parse(extra)).toEqual(extra);
  });

  it.each([
    ['atPeriod past the Horizon', { kind: 'lump-sum', amount: 1_000_000, atPeriod: 600 }],
    ['an amount of 0', { kind: 'lump-sum', amount: 0, atPeriod: 12 }],
    ['a negative fromPeriod', { kind: 'recurring', amount: 100, fromPeriod: -1 }],
    ['a fractional amount', { kind: 'recurring', amount: 100.5, fromPeriod: 0 }],
    ['an unknown kind', { kind: 'monthly', amount: 20_000, fromPeriod: 0 }],
  ])('rejects %s (EC-16)', (_label, extra) => {
    expect(ExtraPaymentSchema.safeParse(extra).success).toBe(false);
  });
});

describe('DebtSimulationInputSchema', () => {
  it('defaults a missing extraPayments to [] (AC-17)', () => {
    expect(DebtSimulationInputSchema.parse({ debt: card, horizonPeriods: 600 })).toEqual({
      debt: card,
      extraPayments: [],
      horizonPeriods: 600,
    });
  });

  it.each([0, 601, 1.5])('rejects horizonPeriods %d (EC-16)', (horizonPeriods) => {
    expect(DebtSimulationInputSchema.safeParse({ debt: card, horizonPeriods }).success).toBe(false);
  });

  it('rejects an invalid ExtraPayment inside the input', () => {
    const input = {
      debt: mortgage,
      extraPayments: [{ kind: 'lump-sum', amount: 0, atPeriod: 0 }],
      horizonPeriods: 600,
    };
    expect(DebtSimulationInputSchema.safeParse(input).success).toBe(false);
  });
});

describe('DebtScheduleSchema', () => {
  const row = {
    period: 0,
    startBalance: 20_000_000,
    interest: 100_000,
    scheduledPrincipal: 19_910,
    extraPrincipal: 0,
    payment: 119_910,
    endBalance: 19_980_090,
    cumulativeInterest: 100_000,
  };
  const schedule = {
    rows: [row],
    totalInterest: 100_000,
    totalPaid: 119_910,
    periodsToPayoff: null,
  };

  it('accepts a DebtSchedule that is not paid off within the Horizon', () => {
    expect(DebtScheduleSchema.parse(schedule)).toEqual(schedule);
  });

  it('accepts an empty DebtSchedule for a zero balance (EC-2)', () => {
    const empty = { rows: [], totalInterest: 0, totalPaid: 0, periodsToPayoff: 0 };
    expect(DebtScheduleSchema.parse(empty)).toEqual(empty);
  });

  it('rejects a negative endBalance', () => {
    const bad = { ...schedule, rows: [{ ...row, endBalance: -1 }] };
    expect(DebtScheduleSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects more than 600 rows', () => {
    const tooLong = { ...schedule, rows: Array.from({ length: 601 }, () => row) };
    expect(DebtScheduleSchema.safeParse(tooLong).success).toBe(false);
  });
});

describe('non-numeric and negative inputs (EC-16)', () => {
  it.each([
    ['a string aprBps on a card', { ...card, aprBps: '2400' }],
    ['a string aprBps on a loan', { ...mortgage, aprBps: '600' }],
    [
      'a negative fixed monthlyPayment',
      { ...card, paymentPlan: { kind: 'fixed', monthlyPayment: -100 } },
    ],
    ['a negative payment-terms monthlyPayment', paymentLoan(1_000_000, 600, -100)],
  ])('DebtSchema rejects %s', (_label, debt) => {
    expect(DebtSchema.safeParse(debt).success).toBe(false);
  });

  it.each([
    ['a string fromPeriod', { kind: 'recurring', amount: 20_000, fromPeriod: '0' }],
    [
      'a string untilPeriod',
      { kind: 'recurring', amount: 20_000, fromPeriod: 0, untilPeriod: '12' },
    ],
    ['a string atPeriod', { kind: 'lump-sum', amount: 1_000_000, atPeriod: '12' }],
    ['a negative recurring amount', { kind: 'recurring', amount: -20_000, fromPeriod: 0 }],
    ['a negative lump-sum amount', { kind: 'lump-sum', amount: -1, atPeriod: 12 }],
  ])('ExtraPaymentSchema rejects %s', (_label, extra) => {
    expect(ExtraPaymentSchema.safeParse(extra).success).toBe(false);
  });

  it.each(['600', null, Number.NaN])(
    'DebtSimulationInputSchema rejects horizonPeriods %s',
    (horizonPeriods) => {
      expect(DebtSimulationInputSchema.safeParse({ debt: card, horizonPeriods }).success).toBe(
        false,
      );
    },
  );
});
