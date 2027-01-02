import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { growthDatasets } from '@/engine/__fixtures__/growth';
import { debtInsightGoldenCases } from '@/engine/__fixtures__/scenarios';
import { debtInsight } from '@/engine/loans/debtInsight';
import { simulateDebt } from '@/engine/loans/simulateDebt';
import { toDebtInput } from '@/engine/profileInputs';
import { simulateProfile } from '@/engine/scenario/simulateProfile';
import { extraPaymentsOf } from '@/engine/scenario/timeline';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { DebtInsightInputSchema, DebtInsightSchema } from '@/schemas/debtInsight';
import type { FinancialProfile } from '@/schemas/profile';
import { HistoricalReturnsSchema } from '@/schemas/returns';

const varying = HistoricalReturnsSchema.parse(growthDatasets.varying);

describe('debtInsight: golden cases', () => {
  it.each(debtInsightGoldenCases)('golden $id, every plan in both views', ({ input, expected }) => {
    const result = debtInsight(DebtInsightInputSchema.parse(input));
    expect(DebtInsightSchema.parse(result)).toEqual(result);

    for (const key of ['current', 'minimum', 'withExtra'] as const) {
      const golden = expected[key];
      const plan = result[key];
      if (!golden) {
        expect(plan).toBeNull();
        continue;
      }
      expect(plan?.periodsToPayoff).toBe(golden.periodsToPayoff);
      expect(plan?.mostlyPrincipalFrom).toBe(golden.mostlyPrincipalFrom);
      expect(plan?.totalInterest).toEqual({
        nominal: golden.totalInterest.nominal,
        todaysDollars: golden.totalInterest.today,
      });
      for (const { period, nominal, today } of golden.rows) {
        for (const [view, [interest, principal, extra, balance]] of [
          ['nominal', nominal],
          ['todaysDollars', today],
        ] as const) {
          expect(plan?.rows[view][period]).toEqual({
            period,
            interest,
            principal,
            extra,
            balance,
          });
        }
      }
    }
  });
});

describe('debtInsight: properties', () => {
  /** Every Debt of a profile with the ExtraPayments its Scenario puts on it. */
  const arbitraryProfile = profileArbitrary({ maxRuns: 100 }).filter(
    ({ debts }) => debts.length > 0,
  );
  const inputsOf = (profile: FinancialProfile) =>
    profile.debts.map((debt) => {
      const extraPayments = extraPaymentsOf(profile.scenarios[0]?.changes ?? [], debt.id);
      return {
        debt,
        extraPayments,
        input: {
          debt: toDebtInput(debt, 600).debt,
          extraPayments,
          inflationBps: profile.assumptions.inflationBps,
        },
      };
    });

  it('splits every payment of the DebtSchedule into interest, principal and extra', () => {
    fc.assert(
      fc.property(arbitraryProfile, (profile) => {
        for (const { debt, extraPayments, input } of inputsOf(profile)) {
          const result = debtInsight(input);
          const schedule = simulateDebt(toDebtInput(debt, 600, extraPayments));
          const plan = result.withExtra ?? result.current;
          expect(
            plan.rows.nominal.map(({ interest, principal, extra }) => interest + principal + extra),
          ).toEqual(schedule.rows.map(({ payment }) => payment));
          expect(result.withExtra === null).toBe(extraPayments.length === 0);
          expect(result.minimum === null).toBe(debt.form === 'amortized');
        }
      }),
      { numRuns: 50 },
    );
  });

  it('never pays off later or costs more interest with extra', () => {
    fc.assert(
      fc.property(arbitraryProfile, (profile) => {
        for (const { input } of inputsOf(profile)) {
          const { current, withExtra } = debtInsight(input);
          if (!withExtra) {
            continue;
          }
          expect(withExtra.periodsToPayoff ?? 601).toBeLessThanOrEqual(
            current.periodsToPayoff ?? 601,
          );
          for (const view of ['nominal', 'todaysDollars'] as const) {
            expect(withExtra.totalInterest[view]).toBeLessThanOrEqual(current.totalInterest[view]);
          }
        }
      }),
      { numRuns: 50 },
    );
  });

  it('has the payoff and total interest of the Projections (AC-28)', () => {
    fc.assert(
      fc.property(arbitraryProfile, (profile) => {
        const input = { profile, horizonPeriods: 2, seed: 7 };
        const changes = (profile.scenarios[0]?.changes ?? []).filter(
          (change) => change.kind === 'extra-payment',
        );
        const sides = {
          current: simulateProfile(input, [], taxYear2026, varying).projection,
          withExtra: simulateProfile(input, changes, taxYear2026, varying).projection,
        };
        inputsOf(profile).forEach(({ input: debtInput }, index) => {
          const result = debtInsight(debtInput);
          for (const key of ['current', 'withExtra'] as const) {
            const plan = result[key] ?? result.current;
            expect(sides[key].debts[index]).toEqual({
              debtId: profile.debts[index]?.id,
              periodsToPayoff: plan.periodsToPayoff,
              totalInterest: plan.totalInterest,
            });
          }
        });
      }),
      { numRuns: 30 },
    );
  });
});
