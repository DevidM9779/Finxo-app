import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { projectionGoldenCases } from '@/engine/__fixtures__/projections';
import { scenarioGoldenCases } from '@/engine/__fixtures__/scenarios';
import { buildFlowGraph } from '@/engine/cashflow/buildFlowGraph';
import { growthIndex } from '@/engine/growth/growthIndex';
import { simulateDebt } from '@/engine/loans/simulateDebt';
import { cents, roundCents } from '@/engine/money';
import { toDebtInput } from '@/engine/profileInputs';
import { findExcessContributions } from '@/engine/scenario/findExcessContributions';
import { spareCash } from '@/engine/scenario/spareCash';
import { extraPaymentsOf } from '@/engine/scenario/timeline';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import { ChangeSchema, type Change } from '@/schemas/scenario';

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

const schedulesWith = (profile: FinancialProfile, changes: readonly Change[]) =>
  profile.debts.map((debt) =>
    simulateDebt(toDebtInput(debt, 600, extraPaymentsOf(changes, debt.id))),
  );

const scenarioSpareCash = (
  profile: FinancialProfile,
  changes: readonly Change[],
  horizon: number,
) => spareCash(profile, taxYear2026, schedulesWith(profile, changes), horizon, changes);

/** A profile and its Changes, squeezed into the first Periods, that fit in gross pay. */
const arbitraryScenario = profileArbitrary({ maxRuns: 100 })
  .map((profile) => ({
    profile,
    changes: (profile.scenarios[0]?.changes ?? []).map((change) =>
      change.kind === 'extra-payment' ? change : { ...change, fromPeriod: change.fromPeriod / 10 },
    ),
  }))
  .filter(({ profile, changes }) => findExcessContributions(profile, changes).length === 0);

describe('spareCash with Changes', () => {
  it.each(scenarioGoldenCases)(
    'golden $id, on both sides',
    ({ profile: raw, horizonPeriods, rows, debts, spare }) => {
      const profile = FinancialProfileSchema.parse(raw);
      const changes = profile.scenarios[0]?.changes ?? [];
      const sides = {
        baseline: schedulesWith(profile, []),
        scenario: schedulesWith(profile, changes),
      };
      const results = {
        baseline: spareCash(profile, taxYear2026, sides.baseline, horizonPeriods),
        scenario: spareCash(profile, taxYear2026, sides.scenario, horizonPeriods, changes),
      };

      for (const side of ['baseline', 'scenario'] as const) {
        expect(rows.map(({ period }) => results[side][period])).toEqual(
          rows.map((row) => row[side].spare),
        );
        expect(
          sides[side].map(({ periodsToPayoff, totalInterest, rows: debtRows }) => ({
            periodsToPayoff,
            nominal: totalInterest,
            today: debtRows.reduce(
              (sum, { interest, period }) =>
                sum +
                roundCents(interest / growthIndex(profile.assumptions.inflationBps, period + 1)),
              0,
            ),
          })),
        ).toEqual(debts[side]);
      }
      if (spare) {
        expect(results.scenario).toEqual(spare);
      }
    },
  );

  it('changes nothing before the Period a Change starts in', () => {
    fc.assert(
      fc.property(arbitraryScenario, ({ profile, changes }) => {
        const amounts = changes.filter((change) => change.kind !== 'extra-payment');
        const first = Math.min(60, ...amounts.map(({ fromPeriod }) => fromPeriod));
        const schedules = schedulesWith(profile, []);
        expect(spareCash(profile, taxYear2026, schedules, 60, amounts).slice(0, first)).toEqual(
          spareCash(profile, taxYear2026, schedules, 60).slice(0, first),
        );
      }),
    );
  });

  it('changes nothing when a Change sets the current amount', () => {
    fc.assert(
      fc.property(
        profileArbitrary({ maxRuns: 100 }),
        fc.integer({ min: 0, max: 59 }),
        (profile, fromPeriod) => {
          const changes: Change[] = [
            ...profile.expenses.map((expense, i) => ({
              id: testId(800 + i),
              kind: 'expense-amount' as const,
              expenseId: expense.id,
              fromPeriod,
              monthlyAmount: expense.monthlyAmount,
            })),
            ...profile.accounts.map((account, i) => ({
              id: testId(900 + i),
              kind: 'contribution-amount' as const,
              accountId: account.id,
              fromPeriod,
              monthlyContribution: account.monthlyContribution,
            })),
          ];
          const schedules = schedulesWith(profile, []);
          expect(spareCash(profile, taxYear2026, schedules, 60, changes)).toEqual(
            spareCash(profile, taxYear2026, schedules, 60),
          );
        },
      ),
    );
  });

  const parse = (change: unknown) => ChangeSchema.parse(change);

  it('only takes what is still owed for a larger ExtraPayment (EC-3)', () => {
    const lumpSum = parse({
      id: testId(950),
      kind: 'extra-payment',
      debtId: sampleIds.creditCard,
      extraPayment: { kind: 'lump-sum', amount: 100_000_000, atPeriod: 0 },
    });
    const before = scenarioSpareCash(sampleProfile, [], 1);
    const after = scenarioSpareCash(sampleProfile, [lumpSum], 1);
    // The card owes 500,000 plus 10,000 interest, of which 15,000 is the regular payment.
    expect((before[0] ?? 0) - (after[0] ?? 0)).toBe(495_000);
  });

  it('stops an Expense with a new amount of 0 (EC-2)', () => {
    const stop = parse({
      id: testId(951),
      kind: 'expense-amount',
      expenseId: sampleIds.diningOut,
      fromPeriod: 0,
      monthlyAmount: 0,
    });
    const before = scenarioSpareCash(sampleProfile, [], 1);
    expect(scenarioSpareCash(sampleProfile, [stop], 1)).toEqual([(before[0] ?? 0) + 45_000]);
  });

  it('keeps a TaxOverride as entered when a pre-tax contribution changes (AC-2)', () => {
    const profile = FinancialProfileSchema.parse({
      ...sampleProfile,
      scenarios: [],
      assumptions: { ...sampleProfile.assumptions, taxOverrides: { federal: 100_000 } },
    });
    const more = parse({
      id: testId(952),
      kind: 'contribution-amount',
      accountId: sampleIds.account401k,
      fromPeriod: 0,
      monthlyContribution: 65_000,
    });
    // Federal tax stays, and FICA doesn't see 401(k) deferrals, so all 15,000 comes out.
    const before = scenarioSpareCash(profile, [], 1);
    expect(scenarioSpareCash(profile, [more], 1)).toEqual([(before[0] ?? 0) - 15_000]);
  });
});
