import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  homeLoanPayment,
  moveDebtGoldenCases,
  paymentLoanEndBalances,
} from '@/engine/__fixtures__/profileEdits';
import { firstDebtPayment } from '@/engine/cashflow/firstDebtPayment';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { ProfileDebtSchema, type ProfileDebt } from '@/schemas/profileItems';

import { moveDebt } from './moveDebt';

const parseDebt = (debt: object): ProfileDebt =>
  ProfileDebtSchema.parse({ id: testId(1), name: 'Loan', ...debt });

describe('moveDebt', () => {
  it.each(moveDebtGoldenCases)(
    '$id: $description (AC-20, AC-21, EC-20, EC-21)',
    ({ debt, periods, expected }) => {
      const before = parseDebt(debt);
      expect(moveDebt(before, periods)).toEqual({ ...before, ...expected });
    },
  );

  it('follows the loan of M3 month by month', () => {
    const loan = parseDebt(moveDebtGoldenCases.find(({ id }) => id === 'M3')?.debt ?? {});
    expect([1, 2, 3].map((periods) => moveDebt(loan, periods).balance)).toEqual(
      paymentLoanEndBalances,
    );
  });

  it('keeps the derived payment of the home loan (M1, M2)', () => {
    const cases = moveDebtGoldenCases.filter(({ id }) => id === 'M1' || id === 'M2');
    expect(cases).toHaveLength(2);
    for (const { debt, periods } of cases) {
      expect(firstDebtPayment(moveDebt(parseDebt(debt), periods)).payment).toBe(homeLoanPayment);
    }
  });

  it('returns a card unchanged, because spending on it is not known (AC-20)', () => {
    const card = sampleProfile.debts.find(({ id }) => id === sampleIds.creditCard);
    expect(card && moveDebt(card, 12)).toEqual(card);
  });

  it('estimates a loan over at most 600 months (EC-22)', () => {
    // One cent above the interest, so it is still owed after 600 months (debt G21).
    const slowLoan = parseDebt({
      form: 'amortized',
      loanType: 'mortgage',
      balance: 20_000_000,
      aprBps: 600,
      paymentTerms: { kind: 'payment', monthlyPayment: 100_001 },
    });
    expect(moveDebt(slowLoan, 600).balance).toBe(19_996_512);
    expect(moveDebt(slowLoan, 700)).toEqual(moveDebt(slowLoan, 600));
  });

  it('never raises a balance, shortens the term and stays valid (AC-24)', () => {
    fc.assert(
      fc.property(profileArbitrary(), fc.integer({ min: 0, max: 1_199 }), ({ debts }, periods) => {
        for (const debt of debts) {
          const before = structuredClone(debt);
          const moved = moveDebt(debt, periods);
          expect(moved.balance).toBeLessThanOrEqual(debt.balance);
          expect(ProfileDebtSchema.parse(moved)).toEqual(moved);
          if (debt.form === 'amortized' && debt.paymentTerms.kind === 'term') {
            const left = debt.paymentTerms.remainingTermMonths - periods;
            expect(moved).toMatchObject({
              paymentTerms: { kind: 'term', remainingTermMonths: Math.max(1, left) },
            });
          }
          expect(debt).toEqual(before);
        }
      }),
    );
  });
});
