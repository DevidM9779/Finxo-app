import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { growthDatasets } from '@/engine/__fixtures__/growth';
import { scenarioGoldenCases } from '@/engine/__fixtures__/scenarios';
import { projectBaseline } from '@/engine/scenario/projectBaseline';
import { simulateProfile } from '@/engine/scenario/simulateProfile';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema } from '@/schemas/profile';
import { ProjectionSchema } from '@/schemas/projection';
import { HistoricalReturnsSchema } from '@/schemas/returns';

const flat = ([p10, p50, p90]: readonly number[]) => ({ p10, p50, p90 });

describe('simulateProfile: golden cases', () => {
  // C1 needs the bundled HistoricalReturns, so its test lives in `src/workers/`.
  it.each(scenarioGoldenCases.filter(({ dataset }) => dataset !== 'bundled'))(
    'golden $id, the Scenario side in both views',
    ({ profile: raw, dataset, horizonPeriods, seed, rows, debts, spare }) => {
      const profile = FinancialProfileSchema.parse(raw);
      const result = simulateProfile(
        { profile, horizonPeriods, seed },
        profile.scenarios[0]?.changes ?? [],
        taxYear2026,
        HistoricalReturnsSchema.parse(growthDatasets[dataset as 'zeroReturns' | 'varying']),
      );
      const { projection } = result;

      expect(ProjectionSchema.parse(projection)).toEqual(projection);
      expect(result.spare).toEqual(spare);
      expect(result.netRuns).toHaveLength(horizonPeriods);
      expect(
        projection.debts.map(({ periodsToPayoff, totalInterest }) => ({
          periodsToPayoff,
          nominal: totalInterest.nominal,
          today: totalInterest.todaysDollars,
        })),
      ).toEqual(debts.scenario);
      expect(result.schedules.map(({ periodsToPayoff }) => periodsToPayoff)).toEqual(
        debts.scenario.map(({ periodsToPayoff }) => periodsToPayoff),
      );

      for (const { period, scenario } of rows) {
        for (const [view, expected] of [
          ['nominal', scenario.nominal],
          ['todaysDollars', scenario.today],
        ] as const) {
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
    },
  );
});

describe('simulateProfile: properties', () => {
  const varying = HistoricalReturnsSchema.parse(growthDatasets.varying);

  it('is projectBaseline without Changes, also when the profile stores a Scenario', () => {
    fc.assert(
      fc.property(
        profileArbitrary({ maxRuns: 100 }),
        fc.integer({ min: 1, max: 30 }),
        (profile, horizonPeriods) => {
          const input = { profile, horizonPeriods, seed: 7 };
          expect(simulateProfile(input, [], taxYear2026, varying).projection).toEqual(
            projectBaseline(
              { ...input, profile: { ...profile, scenarios: [] } },
              taxYear2026,
              varying,
            ),
          );
        },
      ),
      { numRuns: 30 },
    );
  });
});
