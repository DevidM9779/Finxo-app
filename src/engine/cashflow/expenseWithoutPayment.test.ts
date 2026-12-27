import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { expenseWithoutPaymentGoldenCases } from '@/engine/__fixtures__/profileEdits';
import { cents } from '@/engine/money';

import { expenseWithoutPayment } from './expenseWithoutPayment';

describe('expenseWithoutPayment (AC-12, EC-19)', () => {
  it.each(expenseWithoutPaymentGoldenCases)(
    '$id: $amount without $payment leaves $left',
    ({ amount, payment, left }) => {
      expect(expenseWithoutPayment(cents(amount), cents(payment))).toBe(left);
    },
  );

  it('is never negative, never more than before, and covers the rest of the Expense', () => {
    const arbitraryAmount = fc.integer({ min: 0, max: 1_000_000_000 }).map(cents);
    fc.assert(
      fc.property(arbitraryAmount, arbitraryAmount, (amount, payment) => {
        const left = expenseWithoutPayment(amount, payment);
        expect(left).toBeGreaterThanOrEqual(0);
        expect(left).toBeLessThanOrEqual(amount);
        expect(left + payment).toBeGreaterThanOrEqual(amount);
      }),
    );
  });
});
