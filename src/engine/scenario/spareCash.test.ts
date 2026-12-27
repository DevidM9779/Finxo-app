import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { projectionGoldenCases } from '@/engine/__fixtures__/projections';
import { buildFlowGraph } from '@/engine/cashflow/buildFlowGraph';
import { simulateDebt } from '@/engine/loans/simulateDebt';
import { cents } from '@/engine/money';
import { toDebtInput } from '@/engine/profileInputs';
import { spareCash } from '@/engine/scenario/spareCash';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { sampleProfile } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

const schedulesOf = (profile: FinancialProfile) =>
  profile.debts.map((debt) => simulateDebt(toDebtInput(debt, 600)));

const spareCashOf = (profile: FinancialProfile, horizon: number) =>
  spareCash(profile, taxYear2026, schedulesOf(profile), horizon);

/** The FlowGraph's Unallocated minus its Shortfall. */
function firstMonth(profile: FinancialProfile): number {
  const { nodes } = buildFlowGraph(profile, taxYear2026);
  const amountOf = (kind: 'unallocated' | 'shortfall') =>
    nodes.find((node) => node.kind === kind)?.amount ?? 0;
  return amountOf('unallocated') - amountOf('shortfall');
}

describe('spareCash', () => {
  it.each(projectionGoldenCases)('golden $id', ({ profile, horizonPeriods, rows }) => {
    const result = spareCashOf(FinancialProfileSchema.parse(profile), horizonPeriods);
    expect(result).toHaveLength(horizonPeriods);
    expect(rows.map(({ period }) => result[period])).toEqual(rows.map(({ spare }) => spare));
  });

  it('is Unallocated minus Shortfall in Period 0, for every profile (AC-2)', () => {
    fc.assert(
      fc.property(profileArbitrary({ maxRuns: 100 }), (profile) => {
        expect(spareCashOf(profile, 1)).toEqual([firstMonth(profile)]);
      }),
    );
  });

  it('only changes with the Debt payments when nothing grows (AC-4)', () => {
    fc.assert(
      fc.property(profileArbitrary({ maxRuns: 100 }), (generated) => {
        const profile = FinancialProfileSchema.parse({
          ...generated,
          assumptions: { ...generated.assumptions, inflationBps: 0, contributionGrowthBps: 0 },
        });
        const schedules = schedulesOf(profile);
        const paid = (period: number) =>
          schedules.reduce((sum, { rows }) => sum + (rows[period]?.payment ?? 0), 0);
        const result = spareCash(profile, taxYear2026, schedules, 40);
        result.slice(1).forEach((amount, index) => {
          expect(amount - (result[index] ?? 0)).toBe(paid(index) - paid(index + 1));
        });
      }),
    );
  });

  it('is negative when Take-home pay is below 0 (EC-9)', () => {
    const profile = FinancialProfileSchema.parse({
      ...sampleProfile,
      otherIncomes: [],
      expenses: [],
      debts: [],
      accounts: [],
      assets: [],
      scenarios: [],
      assumptions: { ...sampleProfile.assumptions, taxOverrides: { federal: cents(2_000_000) } },
    });
    const result = spareCashOf(profile, 13);
    expect(result[0]).toBe(firstMonth(profile));
    expect(result[0]).toBeLessThan(0);
    expect(result[12]).toBeLessThan(result[0] ?? 0);
  });
});
