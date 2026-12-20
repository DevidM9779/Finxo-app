import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { debtGoldenCases, scheduledPaymentBenchmarks } from '@/engine/__fixtures__/debts';
import { cents } from '@/engine/money';

import { periodInterest } from './interest';
import { scheduledPayment } from './scheduledPayment';

const MAX_TERM = 600;
const arbitraryBalance = fc.integer({ min: 0, max: 1_000_000_000 });
const arbitraryPositiveApr = fc.integer({ min: 1, max: 9_999 });
const arbitraryTerm = fc.integer({ min: 1, max: MAX_TERM });

/** Independent reference: B / n rounded half away from zero, in BigInt. */
function referenceZeroAprPayment(balance: number, termMonths: number): number {
  const b = BigInt(balance);
  const n = BigInt(termMonths);
  return Number(2n * (b % n) >= n ? b / n + 1n : b / n);
}

describe('scheduledPayment at 0% APR (EC-1)', () => {
  it('never divides by zero: every term 1–600 gives the rounded B / n (property)', () => {
    fc.assert(
      fc.property(arbitraryBalance, (balance) => {
        for (let termMonths = 1; termMonths <= MAX_TERM; termMonths += 1) {
          const payment = scheduledPayment(cents(balance), 0, termMonths);
          expect(Number.isSafeInteger(payment)).toBe(true);
          expect(payment).toBe(referenceZeroAprPayment(balance, termMonths));
          // |n × payment − B| ≤ n / 2, written without fractions.
          expect(2 * Math.abs(termMonths * payment - balance)).toBeLessThanOrEqual(termMonths);
        }
      }),
      { numRuns: 20 },
    );
  });
});

describe('scheduledPayment above 0% APR', () => {
  it('covers the interest and never exceeds balance + interest (property)', () => {
    fc.assert(
      fc.property(arbitraryBalance, arbitraryPositiveApr, arbitraryTerm, (balance, aprBps, n) => {
        const interest = periodInterest(cents(balance), aprBps);
        const payment = scheduledPayment(cents(balance), aprBps, n);
        expect(payment).toBeGreaterThanOrEqual(interest);
        expect(payment).toBeLessThanOrEqual(balance + interest);
      }),
    );
  });

  it('equals balance + interest for a 1-month term (property, EC-3)', () => {
    fc.assert(
      fc.property(arbitraryBalance, arbitraryPositiveApr, (balance, aprBps) => {
        expect(scheduledPayment(cents(balance), aprBps, 1)).toBe(
          balance + periodInterest(cents(balance), aprBps),
        );
      }),
    );
  });

  it('never rises with a longer term and never falls with a higher APR (property)', () => {
    fc.assert(
      fc.property(
        arbitraryBalance,
        fc.integer({ min: 0, max: 9_998 }),
        fc.integer({ min: 1, max: MAX_TERM - 1 }),
        (balance, aprBps, n) => {
          const payment = scheduledPayment(cents(balance), aprBps, n);
          expect(scheduledPayment(cents(balance), aprBps, n + 1)).toBeLessThanOrEqual(payment);
          expect(scheduledPayment(cents(balance), aprBps + 1, n)).toBeGreaterThanOrEqual(payment);
        },
      ),
    );
  });
});

describe('scheduledPayment golden cases', () => {
  it.each(scheduledPaymentBenchmarks)(
    'published benchmark: $balance at $aprBps bps over $termMonths months → $payment (AC-2)',
    ({ balance, aprBps, termMonths, payment }) => {
      expect(scheduledPayment(cents(balance), aprBps, termMonths)).toBe(payment);
    },
  );

  it.each([
    ['G4', 27_778], // 0% APR, 27,777.78 rounds up (EC-1, EC-17)
    ['G5', 142_857], // 0% APR, 142,857.14 rounds down (EC-1)
    ['G22', 8], // payment equals the interest (EC-10)
    ['G23', 83_325_000], // $10M at 99.99% over 600 months (EC-11)
    ['G24', 1_005_000], // 1-month term (EC-3)
    ['G25', 1], // 0% APR, 301 / 600 = 0.5017 rounds up (EC-18)
  ])('golden %s: scheduled payment %d', (id, expected) => {
    const golden = debtGoldenCases.find((c) => c.id === id);
    if (golden?.input.debt.form !== 'amortized') {
      throw new Error(`Missing amortized golden case ${id}`);
    }
    const { debt } = golden.input;
    if (debt.paymentTerms.kind !== 'term') {
      throw new Error(`Golden case ${id} is not a term loan`);
    }
    expect(golden.expected.scheduledPayment).toBe(expected);
    expect(
      scheduledPayment(cents(debt.balance), debt.aprBps, debt.paymentTerms.remainingTermMonths),
    ).toBe(expected);
  });
});
