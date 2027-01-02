import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { growthDatasets } from '@/engine/__fixtures__/growth';
import { scenarioGoldenCases } from '@/engine/__fixtures__/scenarios';
import { employerMatch } from '@/engine/growth/employerMatch';
import { cents } from '@/engine/money';
import { toTaxInput } from '@/engine/profileInputs';
import { compareScenario } from '@/engine/scenario/compareScenario';
import { findExcessContributions } from '@/engine/scenario/findExcessContributions';
import { projectBaseline } from '@/engine/scenario/projectBaseline';
import { segmentAt, timeline } from '@/engine/scenario/timeline';
import { estimateTaxes } from '@/engine/tax/estimateTaxes';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { ComparisonSchema } from '@/schemas/comparison';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import { preTaxKind } from '@/schemas/profileItems';
import type { Change } from '@/schemas/scenario';
import { HistoricalReturnsSchema } from '@/schemas/returns';

const varying = HistoricalReturnsSchema.parse(growthDatasets.varying);
const zeroReturns = HistoricalReturnsSchema.parse(growthDatasets.zeroReturns);
const flat = ([p10, p50, p90]: readonly number[]) => ({ p10, p50, p90 });
const zero = { p10: 0, p50: 0, p90: 0 };

const compare = (profile: FinancialProfile, horizonPeriods: number, dataset = varying) =>
  compareScenario({ profile, horizonPeriods, seed: 7 }, taxYear2026, dataset);

const withChanges = (profile: FinancialProfile, changes: readonly Change[]): FinancialProfile => ({
  ...profile,
  scenarios: [{ id: sampleIds.scenario, name: 'My scenario', changes: [...changes] }],
});

/** A profile with its Changes squeezed into the first Periods, that fits in gross pay. */
const arbitraryScenario = profileArbitrary({ maxRuns: 100 })
  .map((profile) => {
    const changes = (profile.scenarios[0]?.changes ?? []).map((change) =>
      change.kind === 'extra-payment' ? change : { ...change, fromPeriod: change.fromPeriod / 10 },
    );
    return { ...profile, scenarios: profile.scenarios.map((s) => ({ ...s, changes })) };
  })
  .filter(
    (profile) => findExcessContributions(profile, profile.scenarios[0]?.changes ?? []).length === 0,
  );
const arbitraryHorizon = fc.integer({ min: 1, max: 30 });
const few = { numRuns: 100 };

describe('compareScenario: golden cases', () => {
  // C1 needs the bundled HistoricalReturns, so its test lives in `src/workers/`.
  it.each(scenarioGoldenCases.filter(({ dataset }) => dataset !== 'bundled'))(
    'golden $id, in both views',
    ({
      profile: raw,
      dataset,
      horizonPeriods,
      seed,
      rows,
      debts,
      firstShortfall,
      monthlyEffect,
    }) => {
      const result = compareScenario(
        { profile: FinancialProfileSchema.parse(raw), horizonPeriods, seed },
        taxYear2026,
        HistoricalReturnsSchema.parse(growthDatasets[dataset as 'zeroReturns' | 'varying']),
      );

      expect(ComparisonSchema.parse(result)).toEqual(result);
      expect(result.firstShortfall).toEqual(firstShortfall);
      expect(result.monthlyEffect).toEqual(monthlyEffect);
      expect(result.netWorthGap.nominal).toHaveLength(horizonPeriods);
      for (const side of ['baseline', 'scenario'] as const) {
        expect(
          result[side].debts.map(({ periodsToPayoff, totalInterest }) => ({
            periodsToPayoff,
            nominal: totalInterest.nominal,
            today: totalInterest.todaysDollars,
          })),
        ).toEqual(debts[side]);
      }
      for (const row of rows) {
        const { period, gap } = row;
        expect(result.netWorthGap.nominal[period]).toEqual(flat(gap.nominal));
        expect(result.netWorthGap.todaysDollars[period]).toEqual(flat(gap.today));
        for (const side of ['baseline', 'scenario'] as const) {
          for (const [view, expected] of [
            ['nominal', row[side].nominal],
            ['todaysDollars', row[side].today],
          ] as const) {
            const projection = result[side];
            expect(projection.rows[view][period]?.netWorth).toEqual(flat(expected.nw));
            expect(projection.rows[view][period]?.debts).toBe(expected.debts);
            expect(projection.accounts.map(({ series }) => series[view][period]?.balance)).toEqual(
              expected.per.map(flat),
            );
          }
        }
      }
    },
  );
});

describe('compareScenario: properties', () => {
  it('has equal sides and no NetWorthGap without Changes (AC-5)', () => {
    fc.assert(
      fc.property(arbitraryScenario, arbitraryHorizon, (generated, horizon) => {
        const result = compare({ ...generated, scenarios: [] }, horizon);
        expect(result.scenario).toEqual(result.baseline);
        expect(result.netWorthGap.nominal).toEqual(result.netWorthGap.nominal.map(() => zero));
        expect(result.netWorthGap.todaysDollars).toEqual(result.netWorthGap.nominal);
        expect(result.monthlyEffect).toBeNull();
      }),
      few,
    );
  });

  it('has the Baseline of projectBaseline, whatever the Scenario is', () => {
    fc.assert(
      fc.property(arbitraryScenario, arbitraryHorizon, (profile, horizon) => {
        const before = structuredClone(profile);
        const result = compare(profile, horizon);
        expect(result.baseline).toEqual(
          projectBaseline({ profile, horizonPeriods: horizon, seed: 7 }, taxYear2026, varying),
        );
        // The schema checks that every NetWorthGap is ordered.
        expect(ComparisonSchema.parse(result)).toEqual(result);
        expect(profile).toEqual(before);
      }),
      few,
    );
  });

  it('neither creates nor loses money with 0% returns, inflation and interest', () => {
    fc.assert(
      fc.property(arbitraryScenario, arbitraryHorizon, (generated, horizon) => {
        const profile = FinancialProfileSchema.parse({
          ...generated,
          debts: generated.debts.map((debt) => ({ ...debt, aprBps: 0 })),
          assumptions: { ...generated.assumptions, inflationBps: 0, contributionGrowthBps: 0 },
        });
        const segments = timeline(profile, profile.scenarios[0]?.changes ?? []);
        /** What one month adds to Net worth, apart from what both sides share. */
        const monthly = (segment: FinancialProfile) => {
          const { takeHomePay } = estimateTaxes(toTaxInput(segment), taxYear2026);
          const paycheck = segment.accounts.reduce((sum, account) => {
            const pay = segment.earners.find(({ id }) => id === account.earnerId);
            const match = employerMatch(
              account.monthlyContribution,
              pay?.grossMonthlyIncome ?? cents(0),
              account.employerMatch?.tiers ?? [],
            );
            return sum + match + (preTaxKind(account) === null ? 0 : account.monthlyContribution);
          }, 0);
          const expenses = segment.expenses.reduce((sum, e) => sum + e.monthlyAmount, 0);
          return takeHomePay + paycheck - expenses;
        };

        let expected = 0;
        compare(profile, horizon, zeroReturns).netWorthGap.nominal.forEach((gap, period) => {
          expected += monthly(segmentAt(segments, period).profile) - monthly(profile);
          expect(gap).toEqual({ p10: expected, p50: expected, p90: expected });
        });
      }),
      few,
    );
  });

  it('throws for a Scenario over gross pay: the screen checks first (AC-10)', () => {
    const over = withChanges(sampleProfile, [
      {
        id: sampleIds.contributionChange,
        kind: 'contribution-amount',
        accountId: sampleIds.account401k,
        fromPeriod: 0,
        monthlyContribution: cents(1_000_000),
      },
    ]);
    expect(() => compare(over, 3)).toThrow('gross pay');
  });
});
