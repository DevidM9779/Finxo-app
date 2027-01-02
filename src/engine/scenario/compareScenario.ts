import { growthIndex } from '@/engine/growth/growthIndex';
import { nearestRankBand } from '@/engine/growth/percentile';
import { roundCents, type Cents } from '@/engine/money';
import type { Comparison } from '@/schemas/comparison';
import type { ProjectionInput } from '@/schemas/projection';
import type { HistoricalReturns } from '@/schemas/returns';
import type { TaxYearTable } from '@/schemas/tax';

import { findExcessContributions } from './findExcessContributions';
import { monthlyEffect } from './monthlyEffect';
import { simulateProfile, type ProfileSimulation } from './simulateProfile';

/** The first Period with negative SpareCash, or `null`. */
function firstShortfallOf({ spare }: ProfileSimulation): number | null {
  const period = spare.findIndex((amount) => amount < 0);
  return period < 0 ? null : period;
}

/**
 * The NetWorthGap (AC-6): per Period and MarketPath, the Scenario's Net worth minus the Baseline's,
 * and only then a Band. Run j faces the same MarketPath on both sides (ADR 0019). Assets are the
 * same on both, so only the Accounts, UncoveredShortfall and Debts differ.
 */
function netWorthGap(
  baseline: ProfileSimulation,
  scenario: ProfileSimulation,
  inflationBps: number,
): Comparison['netWorthGap'] {
  const nominal = scenario.netRuns.map((runs, period) => {
    const before = baseline.netRuns[period];
    const owed =
      (scenario.projection.rows.nominal[period]?.debts ?? Number.NaN) -
      (baseline.projection.rows.nominal[period]?.debts ?? Number.NaN);
    return nearestRankBand(runs.map((net, run) => net - (before?.[run] ?? Number.NaN) - owed));
  });
  return {
    nominal,
    todaysDollars: nominal.map(({ p10, p50, p90 }, period) => {
      // Balances are end-of-Period amounts, so prices have risen for period + 1 months (ADR 0019).
      const level = growthIndex(inflationBps, period + 1);
      const toTodaysDollars = (amount: Cents) => roundCents(amount / level);
      return { p10: toTodaysDollars(p10), p50: toTodaysDollars(p50), p90: toTodaysDollars(p90) };
    }),
  };
}

/**
 * The Comparison of the profile's Scenario with the Baseline (spec 008, ADR 0024). Both sides run
 * the same simulation with the same seed and Horizon. Pure and deterministic; `input` and `dataset`
 * must already be parsed. Nothing is mutated.
 *
 * Throws an `Error` when contributions are more than gross pay: the caller checks that first with
 * `findExcessContributions` (AC-10). Throws a `RangeError` if an amount leaves the safe-integer
 * range.
 */
export function compareScenario(
  input: ProjectionInput,
  table: TaxYearTable,
  dataset: HistoricalReturns,
): Comparison {
  const { profile } = input;
  const changes = profile.scenarios[0]?.changes ?? [];
  if (findExcessContributions(profile, changes).length > 0) {
    throw new Error('The Scenario has contributions above gross pay.');
  }
  const baseline = simulateProfile(input, [], table, dataset);
  const scenario = simulateProfile(input, changes, table, dataset);
  return {
    baseline: baseline.projection,
    scenario: scenario.projection,
    netWorthGap: netWorthGap(baseline, scenario, profile.assumptions.inflationBps),
    firstShortfall: {
      baseline: firstShortfallOf(baseline),
      scenario: firstShortfallOf(scenario),
    },
    monthlyEffect: monthlyEffect(profile, changes, table, scenario.schedules),
  };
}
