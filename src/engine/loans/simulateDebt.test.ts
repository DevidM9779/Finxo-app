import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { debtGoldenCases } from '@/engine/__fixtures__/debts';
import { cents } from '@/engine/money';
import {
  AmortizedDebtSchema,
  DebtScheduleSchema,
  DebtSimulationInputSchema,
  type DebtSchedule,
  type DebtSimulationInput,
  type ExtraPayment,
} from '@/schemas/debt';

import { periodInterest } from './interest';
import { minimumPayment } from './minimumPayment';
import { scheduledPayment } from './scheduledPayment';
import { simulateDebt } from './simulateDebt';

type GoldenId = (typeof debtGoldenCases)[number]['id'];

function goldenCase(id: GoldenId) {
  const golden = debtGoldenCases.find((c) => c.id === id);
  if (!golden) {
    throw new Error(`Missing golden case ${id}`);
  }
  return { golden, input: DebtSimulationInputSchema.parse(golden.input) };
}

/** Runs a golden case and checks every sampled row, the row count and the totals. */
function expectGolden(id: GoldenId): DebtSchedule {
  const { golden, input } = goldenCase(id);
  const schedule = simulateDebt(input);
  expect(schedule.rows).toHaveLength(golden.expected.rowCount);
  for (const row of golden.expected.rows) {
    expect(schedule.rows[row.period]).toEqual(row);
  }
  expect(schedule.totalInterest).toBe(golden.expected.totalInterest);
  expect(schedule.totalPaid).toBe(golden.expected.totalPaid);
  expect(schedule.periodsToPayoff).toBe(golden.expected.periodsToPayoff);
  return schedule;
}

/** AC-14 row invariants and AC-15 totals, for any input and its DebtSchedule. */
function expectInvariants(input: DebtSimulationInput, schedule: DebtSchedule): void {
  let previousEnd = input.debt.balance;
  let cumulative = 0;
  schedule.rows.forEach((row, index) => {
    expect(row.period).toBe(index);
    expect(row.startBalance).toBe(previousEnd);
    expect(row.payment).toBe(row.interest + row.scheduledPrincipal + row.extraPrincipal);
    expect(row.endBalance).toBe(row.startBalance + row.interest - row.payment);
    expect(row.endBalance).toBeGreaterThanOrEqual(0);
    expect(row.scheduledPrincipal).toBeGreaterThanOrEqual(0);
    expect(row.extraPrincipal).toBeGreaterThanOrEqual(0);
    expect(row.endBalance).toBeLessThanOrEqual(row.startBalance);
    cumulative += row.interest;
    expect(row.cumulativeInterest).toBe(cumulative);
    previousEnd = row.endBalance;
  });
  expect(schedule.rows.length).toBeLessThanOrEqual(input.horizonPeriods);
  expect(schedule.totalInterest).toBe(cumulative);
  expect(schedule.totalPaid).toBe(schedule.rows.reduce((total, row) => total + row.payment, 0));
  expect(input.debt.balance + schedule.totalInterest).toBe(schedule.totalPaid + previousEnd);
  if (schedule.periodsToPayoff === null) {
    expect(previousEnd).toBeGreaterThan(0);
    expect(schedule.rows).toHaveLength(input.horizonPeriods);
  } else {
    expect(schedule.periodsToPayoff).toBe(schedule.rows.length);
    expect(previousEnd).toBe(0);
  }
}

/** Balances up to $10M (EC-11); APRs weighted toward 0% (EC-1) and the 9,999 bps maximum. */
const arbitraryBalance = fc.integer({ min: 0, max: 1_000_000_000 });
const arbitraryApr = fc.oneof(
  fc.constant(0),
  fc.constant(9_999),
  fc.integer({ min: 1, max: 9_999 }),
);
const arbitraryHorizon = fc.integer({ min: 1, max: 600 });

const arbitraryTermLoan = fc
  .record({
    balance: arbitraryBalance,
    aprBps: arbitraryApr,
    remainingTermMonths: fc.integer({ min: 1, max: 600 }),
    horizonPeriods: arbitraryHorizon,
    loanType: fc.constantFrom('mortgage' as const, 'auto' as const, 'student' as const),
  })
  .map(
    ({ balance, aprBps, remainingTermMonths, horizonPeriods, loanType }): DebtSimulationInput => ({
      debt: {
        form: 'amortized',
        loanType,
        balance: cents(balance),
        aprBps,
        paymentTerms: { kind: 'term', remainingTermMonths },
      },
      extraPayments: [],
      horizonPeriods,
    }),
  );

describe('simulateDebt: amortized term loans', () => {
  it('golden G1: $200,000 mortgage at 6% over 30 years (AC-1)', () => {
    const schedule = expectGolden('G1');
    expect(schedule.rows[0]?.payment).toBe(119_910);
    expect(schedule.rows[359]?.payment).toBe(120_014); // final payment absorbs the cents (AC-3)
  });

  it.each(['G2', 'G3'] as const)('golden %s: published payment and schedule (AC-2)', (id) => {
    expectGolden(id);
  });

  it.each(['G4', 'G5'] as const)(
    'golden %s: 0% APR uses B / n with no annuity division (AC-4, EC-1, EC-17)',
    (id) => {
      const schedule = expectGolden(id);
      expect(schedule.rows.every((row) => row.interest === 0)).toBe(true);
    },
  );

  it('golden G20: a term longer than the Horizon is not paid off (AC-13, EC-14)', () => {
    expectGolden('G20');
  });

  it('golden G22: a payment equal to the interest is absorbed by the final row (EC-10)', () => {
    const schedule = expectGolden('G22');
    expect(schedule.rows.slice(0, 599).every((row) => row.scheduledPrincipal === 0)).toBe(true);
  });

  it('golden G23: huge values stay safe integers (EC-11)', () => {
    expectGolden('G23');
  });

  it('golden G24: a 1-month term pays balance + interest at once (EC-3)', () => {
    expectGolden('G24');
  });

  it('golden G25: a rounded-up 0% payment pays off before n Periods (AC-3, EC-18)', () => {
    const schedule = expectGolden('G25');
    expect(schedule.periodsToPayoff).toBeLessThan(600);
  });

  it.each([
    [
      'an amortized',
      {
        form: 'amortized',
        loanType: 'mortgage',
        balance: 0,
        aprBps: 600,
        paymentTerms: { kind: 'term', remainingTermMonths: 360 },
      },
    ],
    [
      'a revolving',
      { form: 'revolving', balance: 0, aprBps: 2_400, paymentPlan: { kind: 'minimum' } },
    ],
  ])('ignores ExtraPayments on %s Debt with a zero balance (EC-2)', (_label, debt) => {
    const schedule = simulateDebt(
      DebtSimulationInputSchema.parse({
        debt,
        extraPayments: [
          { kind: 'lump-sum', amount: 1_000_000, atPeriod: 0 },
          { kind: 'recurring', amount: 20_000, fromPeriod: 0 },
        ],
        horizonPeriods: 600,
      }),
    );
    expect(schedule).toEqual({ rows: [], totalInterest: 0, totalPaid: 0, periodsToPayoff: 0 });
  });

  it.each([
    [
      'a revolving Debt (balance + interest overflows)',
      {
        form: 'revolving',
        balance: Number.MAX_SAFE_INTEGER,
        aprBps: 9_999,
        paymentPlan: { kind: 'minimum' },
      },
    ],
    [
      'a 1-month term loan (the derived payment overflows)',
      {
        form: 'amortized',
        loanType: 'mortgage',
        balance: Number.MAX_SAFE_INTEGER,
        aprBps: 9_999,
        paymentTerms: { kind: 'term', remainingTermMonths: 1 },
      },
    ],
  ])('throws a RangeError instead of losing precision for %s (EC-11)', (_label, debt) => {
    const input = DebtSimulationInputSchema.parse({ debt, horizonPeriods: 600 });
    expect(() => simulateDebt(input)).toThrow(RangeError);
  });

  it('gives an empty DebtSchedule for a zero balance (EC-2)', () => {
    const schedule = simulateDebt(
      DebtSimulationInputSchema.parse({
        debt: {
          form: 'amortized',
          loanType: 'auto',
          balance: 0,
          aprBps: 600,
          paymentTerms: { kind: 'term', remainingTermMonths: 60 },
        },
        horizonPeriods: 600,
      }),
    );
    expect(schedule).toEqual({ rows: [], totalInterest: 0, totalPaid: 0, periodsToPayoff: 0 });
  });

  it('keeps every row invariant and pays off within n Periods (property, AC-3, AC-14)', () => {
    fc.assert(
      fc.property(arbitraryTermLoan, (input) => {
        const schedule = simulateDebt(input);
        expectInvariants(input, schedule);
        const { debt } = input;
        if (debt.form !== 'amortized' || debt.paymentTerms.kind !== 'term') {
          return;
        }
        const n = debt.paymentTerms.remainingTermMonths;
        if (input.horizonPeriods < n) {
          return;
        }
        const scheduled = scheduledPayment(debt.balance, debt.aprBps, n);
        const { periodsToPayoff } = schedule;
        expect(periodsToPayoff).not.toBeNull();
        expect(periodsToPayoff).toBeLessThanOrEqual(n);

        // Paid off before n: no final-payment absorption happened, so the last row paid at most
        // the scheduled payment (AC-3, EC-18).
        if (periodsToPayoff !== null && periodsToPayoff > 0 && periodsToPayoff < n) {
          expect(schedule.rows.at(-1)?.payment).toBeLessThanOrEqual(scheduled);
        }

        // At 0% APR no interest is rounded, so a payment that was not rounded up
        // (scheduled × n ≤ B, exact) pays off in exactly n Periods (AC-3).
        if (debt.aprBps === 0 && debt.balance > 0 && scheduled * n <= debt.balance) {
          expect(periodsToPayoff).toBe(n);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('pays off in exactly n Periods at 0% APR whenever the payment was rounded down (property, AC-3, EC-1)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_000_000_000 }),
        fc.integer({ min: 1, max: 600 }),
        (balance, n) => {
          const scheduled = scheduledPayment(cents(balance), 0, n);
          fc.pre(scheduled * n <= balance);
          const schedule = simulateDebt({
            debt: {
              form: 'amortized',
              loanType: 'auto',
              balance: cents(balance),
              aprBps: 0,
              paymentTerms: { kind: 'term', remainingTermMonths: n },
            },
            extraPayments: [],
            horizonPeriods: 600,
          });
          expect(schedule.periodsToPayoff).toBe(n);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('simulateDebt: amortized payment loans', () => {
  it('golden G6: $1,500/month pays off a $200,000 mortgage in 221 Periods (AC-5)', () => {
    const schedule = expectGolden('G6');
    expect(schedule.rows.slice(0, 220).every((row) => row.payment === 150_000)).toBe(true);
  });

  it('golden G21: one cent above the interest is not paid off within the Horizon (AC-13, EC-8)', () => {
    expectGolden('G21');
  });

  it('accepts a payment loan iff it beats the engine interest, and its balance never grows (property, AC-6, EC-9)', () => {
    fc.assert(
      fc.property(
        arbitraryBalance,
        arbitraryApr,
        fc.oneof(fc.integer({ min: -3, max: 3 }), fc.integer({ min: -1_000_000, max: 50_000_000 })),
        arbitraryHorizon,
        (balance, aprBps, offset, horizonPeriods) => {
          const interest = periodInterest(cents(balance), aprBps);
          const monthlyPayment = Math.max(1, interest + offset);
          const debt = {
            form: 'amortized',
            loanType: 'mortgage',
            balance,
            aprBps,
            paymentTerms: { kind: 'payment', monthlyPayment },
          };
          const parsed = AmortizedDebtSchema.safeParse(debt);
          expect(parsed.success).toBe(monthlyPayment > interest);
          if (parsed.success) {
            const input = DebtSimulationInputSchema.parse({ debt, horizonPeriods });
            expectInvariants(input, simulateDebt(input));
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

const arbitraryRevolving = fc
  .record({
    balance: arbitraryBalance,
    aprBps: arbitraryApr,
    fixed: fc.option(fc.integer({ min: 1, max: 50_000_000 }), { nil: undefined }),
    horizonPeriods: arbitraryHorizon,
  })
  .map(({ balance, aprBps, fixed, horizonPeriods }): DebtSimulationInput => ({
    debt: {
      form: 'revolving',
      balance: cents(balance),
      aprBps,
      paymentPlan:
        fixed === undefined ? { kind: 'minimum' } : { kind: 'fixed', monthlyPayment: cents(fixed) },
    },
    extraPayments: [],
    horizonPeriods,
  }));

describe('simulateDebt: revolving Debts', () => {
  it('golden G10: $5,000 card at 24% paying the MinimumPayment (AC-7)', () => {
    expectGolden('G10');
  });

  it('golden G11: a fixed $300 payment (AC-8)', () => {
    expectGolden('G11');
  });

  it('golden G12: a fixed $100 below the MinimumPayment pays the MinimumPayment (AC-8, EC-6)', () => {
    const schedule = expectGolden('G12');
    expect(schedule.rows[0]?.payment).toBe(15_000);
    expect(schedule.rows.some((row) => row.payment === 10_000)).toBe(true);
  });

  it('golden G13: balance + interest under the $25 floor is paid at once (AC-9, EC-5)', () => {
    expectGolden('G13');
  });

  it('golden G14: exact half-cent ties round away from zero (EC-4)', () => {
    expectGolden('G14');
  });

  it('golden G15: a Horizon of 12 stops before payoff (AC-13)', () => {
    expectGolden('G15');
  });

  it('golden G17: 0 bps pays the $25 floor every Period (AC-9, EC-7)', () => {
    const schedule = expectGolden('G17');
    expect(schedule.rows.every((row) => row.payment === 2_500 && row.interest === 0)).toBe(true);
  });

  it('golden G19: a zero balance gives an empty DebtSchedule (EC-2)', () => {
    expectGolden('G19');
  });

  it('never pays less than the MinimumPayment and keeps every row invariant (property, AC-14)', () => {
    fc.assert(
      fc.property(arbitraryRevolving, (input) => {
        const schedule = simulateDebt(input);
        expectInvariants(input, schedule);
        for (const row of schedule.rows) {
          const regular = row.payment - row.extraPrincipal;
          const owed = row.startBalance + row.interest;
          expect(
            regular === owed || regular >= minimumPayment(row.startBalance, row.interest),
          ).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });
});

/** An amortized `payment` loan whose payment beats the first Period's interest (AC-6). */
const arbitraryPaymentLoan = fc
  .record({
    balance: arbitraryBalance,
    aprBps: arbitraryApr,
    overInterest: fc.integer({ min: 1, max: 50_000_000 }),
    horizonPeriods: arbitraryHorizon,
  })
  .map(({ balance, aprBps, overInterest, horizonPeriods }): DebtSimulationInput => ({
    debt: {
      form: 'amortized',
      loanType: 'student',
      balance: cents(balance),
      aprBps,
      paymentTerms: {
        kind: 'payment',
        monthlyPayment: cents(periodInterest(cents(balance), aprBps) + overInterest),
      },
    },
    extraPayments: [],
    horizonPeriods,
  }));

/** Any valid input without ExtraPayments: all three payment rules. */
const arbitraryDebtInput = fc.oneof(arbitraryTermLoan, arbitraryPaymentLoan, arbitraryRevolving);

/** A valid ExtraPayment of either kind, Periods within 0–599. */
const arbitraryExtraPayment: fc.Arbitrary<ExtraPayment> = fc.oneof(
  fc
    .record({
      amount: fc.integer({ min: 1, max: 100_000_000 }),
      fromPeriod: fc.integer({ min: 0, max: 599 }),
      span: fc.option(fc.integer({ min: 0, max: 599 }), { nil: undefined }),
    })
    .map(({ amount, fromPeriod, span }): ExtraPayment => ({
      kind: 'recurring',
      amount: cents(amount),
      fromPeriod,
      ...(span === undefined ? {} : { untilPeriod: Math.min(599, fromPeriod + span) }),
    })),
  fc
    .record({
      amount: fc.integer({ min: 1, max: 100_000_000 }),
      atPeriod: fc.integer({ min: 0, max: 599 }),
    })
    .map(({ amount, atPeriod }): ExtraPayment => ({
      kind: 'lump-sum',
      amount: cents(amount),
      atPeriod,
    })),
);

/** `null` (not paid off within the Horizon) counts as the worst payoff. */
const payoffRank = (periodsToPayoff: number | null) => periodsToPayoff ?? Number.POSITIVE_INFINITY;

describe('simulateDebt: ExtraPayments', () => {
  it('golden G7: +$200/month pays G1 off 108 Periods sooner (AC-10)', () => {
    const schedule = expectGolden('G7');
    expect(schedule.rows.slice(0, -1).every((row) => row.extraPrincipal === 20_000)).toBe(true);
    expect(goldenCase('G1').golden.expected.totalInterest - schedule.totalInterest).toBe(7_980_086);
  });

  it('golden G8: a lump sum applies only in its Period (AC-11)', () => {
    const schedule = expectGolden('G8');
    expect(schedule.rows.filter((row) => row.extraPrincipal > 0).map((row) => row.period)).toEqual([
      12,
    ]);
  });

  it('golden G9: a recurring ExtraPayment applies for Periods 12–23 inclusive (AC-11)', () => {
    const schedule = expectGolden('G9');
    expect(schedule.rows.filter((row) => row.extraPrincipal > 0).map((row) => row.period)).toEqual(
      Array.from({ length: 12 }, (_, i) => 12 + i),
    );
  });

  it('golden G16: the final row caps the ExtraPayment at what is still owed (AC-12)', () => {
    expectGolden('G16');
  });

  it('golden G18: a lump sum larger than the balance is capped and the excess dropped (AC-12, EC-12)', () => {
    expectGolden('G18');
  });

  it('never increases total interest and never delays payoff (property, AC-15)', () => {
    fc.assert(
      fc.property(
        arbitraryDebtInput,
        fc.array(arbitraryExtraPayment, { minLength: 1, maxLength: 3 }),
        (input, extras) => {
          const without = simulateDebt(input);
          const withExtras = simulateDebt({ ...input, extraPayments: extras });
          expectInvariants({ ...input, extraPayments: extras }, withExtras);
          expect(withExtras.totalInterest).toBeLessThanOrEqual(without.totalInterest);
          expect(payoffRank(withExtras.periodsToPayoff)).toBeLessThanOrEqual(
            payoffRank(without.periodsToPayoff),
          );
        },
      ),
      { numRuns: 200 },
    );
  });

  it('leaves the DebtSchedule unchanged when every ExtraPayment falls after it ends (property, EC-13)', () => {
    fc.assert(
      fc.property(arbitraryDebtInput, fc.integer({ min: 1, max: 100_000_000 }), (input, amount) => {
        const without = simulateDebt(input);
        const firstUnused = without.rows.length;
        if (firstUnused > 599) {
          return;
        }
        const extras: ExtraPayment[] = [
          { kind: 'lump-sum', amount: cents(amount), atPeriod: firstUnused },
          { kind: 'recurring', amount: cents(amount), fromPeriod: firstUnused },
        ];
        expect(simulateDebt({ ...input, extraPayments: extras })).toEqual(without);
      }),
      { numRuns: 200 },
    );
  });

  it('keeps a term loan scheduled payment unchanged (property, AC-10)', () => {
    fc.assert(
      fc.property(
        arbitraryTermLoan,
        fc.array(arbitraryExtraPayment, { minLength: 1, maxLength: 3 }),
        (input, extras) => {
          if (input.debt.form !== 'amortized' || input.debt.paymentTerms.kind !== 'term') {
            return;
          }
          const scheduled = scheduledPayment(
            input.debt.balance,
            input.debt.aprBps,
            input.debt.paymentTerms.remainingTermMonths,
          );
          const schedule = simulateDebt({ ...input, extraPayments: extras });
          for (const row of schedule.rows.slice(0, -1)) {
            expect(row.payment - row.extraPrincipal).toBe(scheduled);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

/** Recursively freezes a value, so any mutation by `simulateDebt` throws (ES modules are strict). */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const nested of Object.values(value)) {
      deepFreeze(nested);
    }
    Object.freeze(value);
  }
  return value;
}

describe('simulateDebt: cross-cutting invariants (AC-14, AC-15, AC-16)', () => {
  it('holds every invariant for any valid input, with or without ExtraPayments (property)', () => {
    fc.assert(
      fc.property(
        arbitraryDebtInput,
        fc.array(arbitraryExtraPayment, { maxLength: 3 }),
        (base, extras) => {
          const input = deepFreeze({ ...base, extraPayments: extras });
          const snapshot = structuredClone(input);
          const first = simulateDebt(input);
          const second = simulateDebt(input);

          expectInvariants(input, first);
          expect(second).toEqual(first); // deterministic
          expect(input).toEqual(snapshot); // arguments not mutated
          expect(DebtScheduleSchema.safeParse(first).success).toBe(true);
          const amounts = first.rows.flatMap((row) => Object.values(row));
          amounts.push(first.totalInterest, first.totalPaid);
          expect(amounts.every((value) => Number.isSafeInteger(value))).toBe(true);
        },
      ),
      { numRuns: 300 },
    );
  });

  it.each(debtGoldenCases.map((c) => c.id))('golden sweep: %s matches the fixture', (id) => {
    const schedule = expectGolden(id);
    expect(DebtScheduleSchema.safeParse(schedule).success).toBe(true);
  });
});
