import { addCents, cents, roundCents, type Cents } from '@/engine/money';
import type {
  AccountGrowthInput,
  Band,
  GrowthProjection,
  GrowthSeries,
  GrowthSimulationInput,
  SignedBand,
} from '@/schemas/growth';
import type { HistoricalReturns } from '@/schemas/returns';

import { employerMatch } from './employerMatch';
import { growthIndex } from './growthIndex';
import { sampleMarketPath } from './marketPath';
import { monthlyGrowthFactor } from './monthlyGrowthFactor';
import { nearestRankBand } from './percentile';
import { createRng } from './rng';

const PERIODS_PER_YEAR = 12;

/** Cumulative contributions and EmployerMatch, in one view. */
interface CumulativeInflows {
  contributions: Cents;
  employerMatch: Cents;
}

/** One Account while it is being simulated. */
interface AccountState {
  input: AccountGrowthInput;
  /** The monthly growth rate (growth factor − 1) in each year of the dataset. */
  monthlyRates: number[];
  /** The current balance in each run, in whole Cents. Only a cash flow can take it below 0. */
  balances: Float64Array;
  nominalInflows: CumulativeInflows;
  todaysInflows: CumulativeInflows;
  series: GrowthSeries;
}

const zeroOrMore = (balance: number): number => Math.max(0, balance);

const noInflows = (): CumulativeInflows => ({ contributions: cents(0), employerMatch: cents(0) });

const addInflows = (a: CumulativeInflows, b: CumulativeInflows): CumulativeInflows => ({
  contributions: addCents(a.contributions, b.contributions),
  employerMatch: addCents(a.employerMatch, b.employerMatch),
});

/** `items[index]`, which must exist: a missing item is a bug, never a silent 0. */
function itemAt(items: ArrayLike<number>, index: number): number {
  const item = items[index];
  if (item === undefined) {
    throw new RangeError('Index is outside the simulated range.');
  }
  return item;
}

function startAccount(
  input: AccountGrowthInput,
  dataset: HistoricalReturns,
  inflationBps: number,
  runs: number,
): AccountState {
  let previousCpi = dataset.baseCpi.cpiThousandths;
  const monthlyRates = dataset.years.map((year) => {
    const factor = monthlyGrowthFactor(year, previousCpi, input.account.allocation, inflationBps);
    previousCpi = year.cpiThousandths;
    return factor - 1;
  });
  return {
    input,
    monthlyRates,
    balances: new Float64Array(runs).fill(input.account.balance),
    nominalInflows: noInflows(),
    todaysInflows: noInflows(),
    series: { todaysDollars: [], nominal: [] },
  };
}

/** Appends one Period to a series, in both views. */
function appendRow(
  series: GrowthSeries,
  period: number,
  balance: Band,
  nominalInflows: CumulativeInflows,
  todaysInflows: CumulativeInflows,
  toTodaysDollars: (amount: Cents) => Cents,
): void {
  series.nominal.push({
    period,
    balance,
    cumulativeContributions: nominalInflows.contributions,
    cumulativeEmployerMatch: nominalInflows.employerMatch,
  });
  series.todaysDollars.push({
    period,
    balance: {
      p10: toTodaysDollars(balance.p10),
      p50: toTodaysDollars(balance.p50),
      p90: toTodaysDollars(balance.p90),
    },
    cumulativeContributions: todaysInflows.contributions,
    cumulativeEmployerMatch: todaysInflows.employerMatch,
  });
}

/** One signed Nominal amount per Period that flows into (or out of) one Account. */
export interface CashFlow {
  accountIndex: number;
  amounts: readonly Cents[];
}

/** The GrowthProjection, and what only a Baseline Projection needs from the same runs. */
export interface AccountsSimulation {
  projection: GrowthProjection;
  /** All Accounts minus the UncoveredShortfall, Nominal, per Period. */
  net: SignedBand[];
  /** Nominal, per Period. */
  uncoveredShortfall: Band[];
  /** The amounts behind `net`: per Period, one for every run. A Comparison subtracts them. */
  netRuns: Float64Array[];
}

/**
 * Grows a set of Accounts through many MarketPaths (spec 003, ADRs 0011 and 0019). Pure and deterministic: `input` and `dataset` must already be parsed by
 * `GrowthSimulationInputSchema` and `HistoricalReturnsSchema`.
 *
 * In one run every Account follows the same MarketPath, so the total has its own Band. Each Period
 * a balance first grows, then receives the contribution and EmployerMatch at the end of the Period.
 * MarketPaths depend only on the seed and bootstrap settings, never on the Accounts or the Horizon,
 * so a Baseline and a Scenario with the same seed face the same markets.
 *
 * A `cashFlow` is added to its Account at the end of each Period, after its growth. It can take the
 * balance below 0: that part is the UncoveredShortfall, which doesn't grow and is paid back first
 * (ADR 0023). The Account itself shows 0 then.
 *
 * `contributions[i][period]` replaces the `monthlyContribution` of Account `i`, in the Start month's
 * dollars (ADR 0024). An Account without a list keeps its own amount.
 *
 * Every money amount is rounded once per Period. Throws a `RangeError` if an amount leaves the
 * safe-integer range.
 */
export function simulateAccounts(
  input: GrowthSimulationInput,
  dataset: HistoricalReturns,
  cashFlow?: CashFlow,
  contributions?: readonly (readonly Cents[])[],
): AccountsSimulation {
  const { accounts, horizonPeriods, assumptions, seed } = input;
  const { inflationBps, runs, blockYears } = assumptions;
  const contributionGrowthBps = assumptions.contributionGrowthBps ?? inflationBps;

  const rng = createRng(seed);
  const marketPaths = Array.from({ length: runs }, () =>
    sampleMarketPath(rng, dataset.years.length, blockYears),
  );
  const states = accounts.map((account) => startAccount(account, dataset, inflationBps, runs));
  const total: GrowthSeries = { todaysDollars: [], nominal: [] };
  const net: SignedBand[] = [];
  const uncoveredShortfall: Band[] = [];
  const netRuns: Float64Array[] = [];

  for (let period = 0; period < horizonPeriods; period += 1) {
    const pathYear = Math.floor(period / PERIODS_PER_YEAR);
    // The dataset year each run is in.
    const yearIndexes = marketPaths.map((path) => itemAt(path, pathYear));
    const contributionLevel = growthIndex(contributionGrowthBps, period);
    // Balances are end-of-Period amounts, so prices have risen for period + 1 months.
    const priceLevel = growthIndex(inflationBps, period + 1);
    const toTodaysDollars = (amount: Cents) => roundCents(amount / priceLevel);

    for (const [index, state] of states.entries()) {
      const { account, grossMonthlyIncome = 0 } = state.input;
      const changed = contributions?.[index];
      const monthly = changed ? cents(itemAt(changed, period)) : account.monthlyContribution;
      const contribution = roundCents(monthly * contributionLevel);
      const pay = roundCents(grossMonthlyIncome * contributionLevel);
      const match = employerMatch(contribution, pay, account.employerMatch?.tiers ?? []);
      const flow =
        cashFlow?.accountIndex === index ? cents(itemAt(cashFlow.amounts, period)) : cents(0);
      const inflow = addCents(addCents(contribution, match), flow);

      state.balances = state.balances.map((balance, run) => {
        const rate = itemAt(state.monthlyRates, itemAt(yearIndexes, run));
        const growth = balance > 0 ? roundCents(balance * rate) : cents(0);
        return addCents(addCents(cents(balance), growth), inflow);
      });
      state.nominalInflows = addInflows(state.nominalInflows, {
        contributions: contribution,
        employerMatch: match,
      });
      state.todaysInflows = addInflows(state.todaysInflows, {
        contributions: toTodaysDollars(contribution),
        employerMatch: toTodaysDollars(match),
      });
      appendRow(
        state.series,
        period,
        nearestRankBand(state.balances.map(zeroOrMore)),
        state.nominalInflows,
        state.todaysInflows,
        toTodaysDollars,
      );
    }

    const sumPerRun = (amountOf: (balance: number) => number) =>
      Float64Array.from({ length: runs }, (_, run) =>
        states.reduce(
          (sum, { balances }) => addCents(sum, cents(amountOf(itemAt(balances, run)))),
          cents(0),
        ),
      );
    const totalBand = nearestRankBand(sumPerRun(zeroOrMore));
    const netPerRun = sumPerRun((balance) => balance);
    netRuns.push(netPerRun);
    net.push(nearestRankBand(netPerRun));
    const receiving = cashFlow && states[cashFlow.accountIndex];
    uncoveredShortfall.push(
      receiving
        ? nearestRankBand(receiving.balances.map((balance) => Math.max(0, -balance)))
        : { p10: cents(0), p50: cents(0), p90: cents(0) },
    );
    appendRow(
      total,
      period,
      totalBand,
      states.reduce((sum, { nominalInflows }) => addInflows(sum, nominalInflows), noInflows()),
      states.reduce((sum, { todaysInflows }) => addInflows(sum, todaysInflows), noInflows()),
      toTodaysDollars,
    );
  }

  return {
    projection: { accounts: states.map(({ series }) => series), total },
    net,
    uncoveredShortfall,
    netRuns,
  };
}
