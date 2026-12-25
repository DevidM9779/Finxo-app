import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { debtGoldenCases } from '@/engine/__fixtures__/debts';
import { firstDebtPayment } from '@/engine/cashflow/firstDebtPayment';
import { testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { ProfileDebtSchema, type ProfileDebt } from '@/schemas/profileItems';

/** The Debt of a golden case of spec 002, as an item of a profile. */
function goldenDebt(id: string): ProfileDebt {
  const golden = debtGoldenCases.find((candidate) => candidate.id === id);
  return ProfileDebtSchema.parse({ ...golden?.input.debt, id: testId(1), name: id });
}

describe('firstDebtPayment', () => {
  // Expected values: Period 0 of the golden DebtSchedules in `__fixtures__/debts.ts`, computed by
  // the exact-rational script of spec 002. A MinimumPayment is interest + 1% of the balance, at
  // least $25, capped at what is owed (ADR 0018).
  it.each([
    ['G1', 'a mortgage', { payment: 119_910, interest: 100_000 }],
    ['G10', 'a card on the minimum', { payment: 15_000, interest: 10_000, minimumPayment: 15_000 }],
    ['G11', 'a card paying $300', { payment: 30_000, interest: 10_000, minimumPayment: 15_000 }],
    [
      'G12',
      'a card paying less than the minimum (EC-5)',
      { payment: 15_000, interest: 10_000, minimumPayment: 15_000 },
    ],
    ['G13', 'a $20 card', { payment: 2_040, interest: 40, minimumPayment: 2_040 }],
    ['G19', 'a card with balance 0 (EC-4)', { payment: 0, interest: 0, minimumPayment: 0 }],
    ['G24', 'a loan in its last month (EC-6)', { payment: 1_005_000, interest: 5_000 }],
  ])('golden %s: %s', (id, _description, expected) => {
    expect(firstDebtPayment(goldenDebt(id))).toEqual(expected);
  });

  it('covers the interest and the MinimumPayment, and never more than is owed', () => {
    fc.assert(
      fc.property(profileArbitrary(), ({ debts }) => {
        for (const debt of debts) {
          const { payment, interest, minimumPayment } = firstDebtPayment(debt);
          expect(payment).toBeLessThanOrEqual(debt.balance + interest);
          expect(payment).toBeGreaterThanOrEqual(interest);
          expect(minimumPayment !== undefined).toBe(debt.form === 'revolving');
          expect(payment).toBeGreaterThanOrEqual(minimumPayment ?? 0);
        }
      }),
    );
  });
});
