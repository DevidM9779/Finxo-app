import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import { projectionGoldenCases } from '@/engine/__fixtures__/projections';
import { cents } from '@/engine/money';
import { sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { ProjectionSchema, type Projection } from '@/schemas/projection';
import { runProjection } from '@/workers/runProjection';

const flat = ([p10, p50, p90]: readonly number[]) => ({ p10, p50, p90 });

const projectionOf = (input: unknown): Projection => {
  const result = runProjection(input);
  if (!result.ok) {
    throw new Error(result.reason);
  }
  return result.projection;
};

describe('runProjection', () => {
  // Golden P1: the reference script of the fixture, on the bundled HistoricalReturns.
  it('gives golden P1, in both views', () => {
    const golden = projectionGoldenCases.find(({ id }) => id === 'P1');
    if (!golden) {
      throw new Error('No golden case P1');
    }
    const { profile, horizonPeriods, seed, start, debts, rows } = golden;
    const result = projectionOf({ profile, horizonPeriods, seed });

    expect(ProjectionSchema.parse(result)).toEqual(result);
    expect(result.startingNetWorth).toBe(start);
    expect(result.firstSpareCash).toBe(rows[0]?.spare);
    expect(result.spareCashAccountId).toBeNull();
    expect(
      result.debts.map(({ periodsToPayoff, totalInterest }) => ({
        periodsToPayoff,
        nominal: totalInterest.nominal,
        today: totalInterest.todaysDollars,
      })),
    ).toEqual(debts);

    for (const sample of rows) {
      const { period } = sample;
      for (const [view, expected] of [
        ['nominal', sample.nominal],
        ['todaysDollars', sample.today],
      ] as const) {
        expect(result.rows[view][period]).toEqual({
          period,
          netWorth: flat(expected.nw),
          accounts: flat(expected.held),
          uncoveredShortfall: flat(expected.short),
          assets: expected.assets,
          debts: expected.debts,
          cumulativeInterest: expected.ci,
        });
        expect(result.equity.map(({ series }) => series[view][period])).toEqual(expected.eq);
        expect(result.accounts.map(({ series }) => series[view][period]?.balance)).toEqual(
          expected.per.map(flat),
        );
      }
    }
  });

  it.each([
    ['nothing', undefined],
    ['a Horizon of 0', { profile: sampleProfile, horizonPeriods: 0, seed: 1 }],
    ['an invalid profile', { profile: {}, horizonPeriods: 12, seed: 1 }],
  ])('refuses %s with a Zod error (AC-15)', (_label, input) => {
    expect(() => runProjection(input)).toThrow(ZodError);
  });

  it('says that an amount is too large (EC-13)', () => {
    const marketValue = cents(Number.MAX_SAFE_INTEGER);
    const profile = {
      ...sampleProfile,
      assets: [
        { id: testId(11), name: 'Home', marketValue },
        { id: testId(12), name: 'Car', marketValue },
      ],
    };
    expect(runProjection({ profile, horizonPeriods: 12, seed: 1 })).toEqual({
      ok: false,
      reason: 'too-large',
    });
  });
});
