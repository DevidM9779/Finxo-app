import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import { projectionGoldenCases } from '@/engine/__fixtures__/projections';
import { scenarioGoldenCases } from '@/engine/__fixtures__/scenarios';
import { cents } from '@/engine/money';
import { sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { ComparisonSchema } from '@/schemas/comparison';
import { runComparison } from '@/workers/runComparison';

const flat = ([p10, p50, p90]: readonly number[]) => ({ p10, p50, p90 });

describe('runComparison', () => {
  // Golden C1: the reference scripts of the fixture, on the bundled HistoricalReturns.
  it('gives golden C1, in both views', () => {
    const golden = scenarioGoldenCases.find(({ id }) => id === 'C1');
    const p1 = projectionGoldenCases.find(({ id }) => id === 'P1');
    if (!golden || !p1) {
      throw new Error('No golden case C1 or P1');
    }
    const { profile, horizonPeriods, seed, rows, debts, firstShortfall, monthlyEffect } = golden;

    const result = runComparison({ profile, horizonPeriods, seed });

    if (!result.ok) {
      throw new Error(result.reason);
    }
    const { comparison } = result;
    expect(ComparisonSchema.parse(comparison)).toEqual(comparison);
    expect(comparison.firstShortfall).toEqual(firstShortfall);
    expect(comparison.monthlyEffect).toEqual(monthlyEffect);
    for (const side of ['baseline', 'scenario'] as const) {
      expect(
        comparison[side].debts.map(({ periodsToPayoff, totalInterest }) => ({
          periodsToPayoff,
          nominal: totalInterest.nominal,
          today: totalInterest.todaysDollars,
        })),
      ).toEqual(debts[side]);
    }
    for (const row of rows) {
      const { period, gap } = row;
      expect(comparison.netWorthGap.nominal[period]).toEqual(flat(gap.nominal));
      expect(comparison.netWorthGap.todaysDollars[period]).toEqual(flat(gap.today));
      for (const side of ['baseline', 'scenario'] as const) {
        for (const [view, expected] of [
          ['nominal', row[side].nominal],
          ['todaysDollars', row[side].today],
        ] as const) {
          const projection = comparison[side];
          expect(projection.rows[view][period]).toEqual({
            period,
            netWorth: flat(expected.nw),
            accounts: flat(expected.held),
            uncoveredShortfall: flat(expected.short),
            assets: expected.assets,
            debts: expected.debts,
            cumulativeInterest: expected.ci,
          });
          expect(projection.equity.map(({ series }) => series[view][period])).toEqual(expected.eq);
          expect(projection.accounts.map(({ series }) => series[view][period]?.balance)).toEqual(
            expected.per.map(flat),
          );
        }
      }
    }
  });

  it.each([
    ['nothing', undefined],
    ['a Horizon of 0', { profile: sampleProfile, horizonPeriods: 0, seed: 1 }],
    ['an invalid profile', { profile: {}, horizonPeriods: 12, seed: 1 }],
  ])('refuses %s with a Zod error (AC-11)', (_label, input) => {
    expect(() => runComparison(input)).toThrow(ZodError);
  });

  it('says that an amount is too large (EC-21)', () => {
    const marketValue = cents(Number.MAX_SAFE_INTEGER);
    const profile = {
      ...sampleProfile,
      assets: [
        { id: testId(11), name: 'Home', marketValue },
        { id: testId(12), name: 'Car', marketValue },
      ],
    };
    expect(runComparison({ profile, horizonPeriods: 12, seed: 1 })).toEqual({
      ok: false,
      reason: 'too-large',
    });
  });
});
