import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { scenarioGoldenCases } from '@/engine/__fixtures__/scenarios';
import { simulateDebt } from '@/engine/loans/simulateDebt';
import { cents } from '@/engine/money';
import { toDebtInput } from '@/engine/profileInputs';
import { findExcessContributions } from '@/engine/scenario/findExcessContributions';
import { monthlyEffect } from '@/engine/scenario/monthlyEffect';
import { spareCash } from '@/engine/scenario/spareCash';
import { extraPaymentsOf } from '@/engine/scenario/timeline';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { MonthlyEffectSchema } from '@/schemas/comparison';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import type { Change } from '@/schemas/scenario';

const effectOf = (profile: FinancialProfile, changes: readonly Change[]) =>
  monthlyEffect(
    profile,
    changes,
    taxYear2026,
    profile.debts.map((debt) =>
      simulateDebt(toDebtInput(debt, 600, extraPaymentsOf(changes, debt.id))),
    ),
  );

describe('monthlyEffect', () => {
  it.each(scenarioGoldenCases)('golden $id', ({ profile: raw, monthlyEffect: expected }) => {
    const profile = FinancialProfileSchema.parse(raw);
    const result = effectOf(profile, profile.scenarios[0]?.changes ?? []);
    expect(result).toEqual(expected);
    expect(MonthlyEffectSchema.parse(result)).toEqual(result);
  });

  it('is null without Changes, or with only lump sums', () => {
    expect(effectOf(sampleProfile, [])).toBeNull();
    const lumpSum: Change = {
      id: sampleIds.extraPaymentChange,
      kind: 'extra-payment',
      debtId: sampleIds.creditCard,
      extraPayment: { kind: 'lump-sum', amount: cents(100), atPeriod: 3 },
    };
    expect(effectOf(sampleProfile, [lumpSum])).toBeNull();
  });

  it('is the difference in SpareCash when nothing grows and there are no Debts', () => {
    fc.assert(
      fc.property(profileArbitrary({ maxRuns: 100 }), (generated) => {
        const profile = FinancialProfileSchema.parse({
          ...generated,
          debts: [],
          assets: [],
          scenarios: [],
          assumptions: { ...generated.assumptions, inflationBps: 0, contributionGrowthBps: 0 },
        });
        const changes = (generated.scenarios[0]?.changes ?? [])
          .filter((change) => change.kind !== 'extra-payment')
          .map((change) => ({ ...change, fromPeriod: change.fromPeriod / 10 }));
        fc.pre(changes.length > 0 && findExcessContributions(profile, changes).length === 0);

        const result = effectOf(profile, changes);
        const period = result?.period ?? Number.NaN;
        const before = spareCash(profile, taxYear2026, [], period + 1);
        const after = spareCash(profile, taxYear2026, [], period + 1, changes);
        expect(result?.leftOver).toBe((after[period] ?? 0) - (before[period] ?? 0));
      }),
    );
  });
});
