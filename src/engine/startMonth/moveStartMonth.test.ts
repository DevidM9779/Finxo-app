import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { moveStartMonthGoldenCases } from '@/engine/__fixtures__/profileEdits';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema } from '@/schemas/profile';

import { monthsBetween } from './monthsBetween';
import { moveStartMonth } from './moveStartMonth';

describe('moveStartMonth', () => {
  it.each(moveStartMonthGoldenCases)(
    '$id: sampleProfile from $from to $to (AC-21, AC-22)',
    ({ from, to, periods, homeLoan, changes }) => {
      expect(sampleProfile.startMonth).toBe(from);
      expect(monthsBetween(from, to)).toBe(periods);
      const expected = {
        ...sampleProfile,
        startMonth: to,
        debts: sampleProfile.debts.map((debt) =>
          debt.id === sampleIds.homeLoan
            ? {
                ...debt,
                balance: homeLoan.balance,
                paymentTerms: { kind: 'term', remainingTermMonths: homeLoan.remainingTermMonths },
              }
            : debt,
        ),
        scenarios: sampleProfile.scenarios.map((scenario) => ({ ...scenario, changes })),
      };
      expect(moveStartMonth(sampleProfile, to)).toEqual(expected);
    },
  );

  it.each(['2026-12', '2026-11', '2000-01'])(
    'gives an equal profile for %s, which is not later (AC-24, EC-25)',
    (to) => {
      expect(moveStartMonth(sampleProfile, to)).toEqual(sampleProfile);
    },
  );

  it('gives a valid profile where only loans, Changes and the Start month differ (AC-24)', () => {
    const arbitraryMonth = fc
      .record({
        year: fc.integer({ min: 2000, max: 2099 }),
        month: fc.integer({ min: 1, max: 12 }),
      })
      .map(({ year, month }) => `${String(year)}-${String(month).padStart(2, '0')}`);
    fc.assert(
      fc.property(profileArbitrary(), arbitraryMonth, (profile, to) => {
        const before = structuredClone(profile);
        const moved = moveStartMonth(profile, to);
        expect(FinancialProfileSchema.parse(moved)).toEqual(moved);
        expect(moved.startMonth).toBe(to > profile.startMonth ? to : profile.startMonth);

        const { startMonth, debts, scenarios } = moved;
        expect(moved).toEqual({ ...profile, startMonth, debts, scenarios });
        expect(debts.map(({ id }) => id)).toEqual(profile.debts.map(({ id }) => id));
        debts.forEach(({ balance }, index) => {
          expect(balance).toBeLessThanOrEqual(profile.debts[index]?.balance ?? -1);
        });
        expect(profile).toEqual(before);
      }),
    );
  });
});
