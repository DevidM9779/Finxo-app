import { equity } from '@/engine/equity';
import { growthIndex } from '@/engine/growth/growthIndex';
import { simulateAccounts } from '@/engine/growth/simulateAccounts';
import { simulateDebt } from '@/engine/loans/simulateDebt';
import { addCents, cents, roundCents, subtractCents, type Cents } from '@/engine/money';
import { toDebtInput, toGrowthInput } from '@/engine/profileInputs';
import type { TaxYearTable } from '@/schemas/tax';
import type { DebtSchedule } from '@/schemas/debt';
import type { Band, SignedBand } from '@/schemas/growth';
import { MAX_HORIZON_PERIODS } from '@/schemas/period';
import type { FinancialProfile } from '@/schemas/profile';
import type { Projection, ProjectionInput, ProjectionRow } from '@/schemas/projection';
import type { HistoricalReturns } from '@/schemas/returns';

import { spareCash } from './spareCash';
import { spareCashAccount } from './spareCashAccount';

const sumOf = (amounts: readonly Cents[]): Cents => amounts.reduce(addCents, cents(0));

/** `items[index]`, which must exist: a missing item is a bug, never a silent 0. */
function itemAt<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) {
    throw new RangeError('Index is outside the simulated range.');
  }
  return item;
}

const mapBand = (band: SignedBand, change: (amount: Cents) => Cents): Band => ({
  p10: change(band.p10),
  p50: change(band.p50),
  p90: change(band.p90),
});

/** Every Account to grow. The simulated pot, if needed, is one more at the end. */
function accountsSimulationInput(profile: FinancialProfile, horizonPeriods: number, seed: number) {
  const { inflationBps, contributionGrowthBps, runs, blockYears } = profile.assumptions;
  const own = toGrowthInput(profile, { horizonPeriods, seed })?.accounts ?? [];
  const receiving = spareCashAccount(profile);
  const pot = {
    account: {
      type: 'savings' as const,
      balance: cents(0),
      monthlyContribution: cents(0),
      allocation: { stocksBps: 0, bondsBps: 0, cashBps: 10_000 },
    },
  };
  return {
    receiving,
    accountIndex: receiving ? profile.accounts.indexOf(receiving) : own.length,
    input: {
      // Built after parsing, so a profile with 20 Accounts can have the pot too (EC-12).
      accounts: receiving ? own : [...own, pot],
      horizonPeriods,
      assumptions: {
        inflationBps,
        ...(contributionGrowthBps !== undefined && { contributionGrowthBps }),
        runs,
        blockYears,
      },
      seed,
    },
  };
}

/** Interest of one Debt in Today's dollars, deflated Period by Period. */
const todaysInterest = ({ rows }: DebtSchedule, priceLevels: readonly number[]): Cents[] =>
  rows.map(({ interest }, period) => roundCents(interest / itemAt(priceLevels, period)));

/**
 * The Baseline Projection (spec 007, ADR 0023): the FinancialProfile month by month, without a
 * Scenario's Changes. Pure and deterministic; `input` and `dataset` must already be parsed.
 *
 * Only the Accounts depend on the MarketPaths. Debts, Assets and SpareCash are the same in every
 * run, so they shift the Net worth Band and don't change its shape. Each amount in Today's dollars
 * comes from the rounded Nominal amount. Throws a `RangeError` if an amount leaves the safe-integer
 * range.
 */
export function projectBaseline(
  { profile, horizonPeriods, seed }: ProjectionInput,
  table: TaxYearTable,
  dataset: HistoricalReturns,
): Projection {
  const { debts, assets, assumptions } = profile;
  // Over the full 50 years, so payoff and total interest don't depend on the Horizon.
  const schedules = debts.map((debt) => simulateDebt(toDebtInput(debt, MAX_HORIZON_PERIODS)));
  const spare = spareCash(profile, table, schedules, horizonPeriods);
  const { receiving, accountIndex, input } = accountsSimulationInput(profile, horizonPeriods, seed);
  const simulation = simulateAccounts(input, dataset, { accountIndex, amounts: spare });
  // Balances are end-of-Period amounts, so prices have risen for period + 1 months (ADR 0019).
  const priceLevels = Array.from({ length: MAX_HORIZON_PERIODS }, (_, period) =>
    growthIndex(assumptions.inflationBps, period + 1),
  );
  const interestToday = schedules.map((schedule) => todaysInterest(schedule, priceLevels));

  const linkedAssets = assets.flatMap((asset) => {
    const debtIndex = debts.findIndex(({ id }) => id === asset.debtId);
    return debtIndex < 0 ? [] : [{ asset, debtIndex }];
  });
  const equitySeries: Projection['equity'] = linkedAssets.map(({ asset }) => ({
    assetId: asset.id,
    start: equity(asset, debts),
    series: { todaysDollars: [], nominal: [] },
  }));
  const assetsToday = sumOf(assets.map(({ marketValue }) => marketValue));

  const rows: { todaysDollars: ProjectionRow[]; nominal: ProjectionRow[] } = {
    todaysDollars: [],
    nominal: [],
  };
  let interest = cents(0);
  let interestInTodays = cents(0);

  for (let period = 0; period < horizonPeriods; period += 1) {
    const level = itemAt(priceLevels, period);
    const toTodaysDollars = (amount: Cents) => roundCents(amount / level);
    const values = assets.map(({ marketValue }) => roundCents(marketValue * level));
    const assetsNominal = sumOf(values);
    const owed = schedules.map((schedule) => schedule.rows[period]?.endBalance ?? cents(0));
    const debtsNominal = sumOf(owed);
    interest = addCents(
      interest,
      sumOf(schedules.map((schedule) => schedule.rows[period]?.interest ?? cents(0))),
    );
    interestInTodays = addCents(
      interestInTodays,
      sumOf(interestToday.map((amounts) => amounts[period] ?? cents(0))),
    );

    const netWorth = mapBand(itemAt(simulation.net, period), (net) =>
      subtractCents(addCents(net, assetsNominal), debtsNominal),
    );
    const short = itemAt(simulation.uncoveredShortfall, period);
    const { total } = simulation.projection;
    rows.nominal.push({
      period,
      netWorth,
      accounts: itemAt(total.nominal, period).balance,
      uncoveredShortfall: short,
      assets: assetsNominal,
      debts: debtsNominal,
      cumulativeInterest: interest,
    });
    rows.todaysDollars.push({
      period,
      netWorth: mapBand(netWorth, toTodaysDollars),
      accounts: itemAt(total.todaysDollars, period).balance,
      uncoveredShortfall: mapBand(short, toTodaysDollars),
      assets: assetsToday,
      debts: toTodaysDollars(debtsNominal),
      cumulativeInterest: interestInTodays,
    });

    linkedAssets.forEach(({ asset, debtIndex }, i) => {
      const value = roundCents(asset.marketValue * level);
      const nominal = subtractCents(value, itemAt(owed, debtIndex));
      const { series } = itemAt(equitySeries, i);
      series.nominal.push(nominal);
      series.todaysDollars.push(toTodaysDollars(nominal));
    });
  }

  const accountIds = profile.accounts.map(({ id }) => id);
  return {
    startingNetWorth: subtractCents(
      addCents(sumOf(profile.accounts.map(({ balance }) => balance)), assetsToday),
      sumOf(debts.map(({ balance }) => balance)),
    ),
    firstSpareCash: itemAt(spare, 0),
    spareCashAccountId: receiving?.id ?? null,
    rows,
    accounts: simulation.projection.accounts.map((series, i) => ({
      accountId: accountIds[i] ?? null,
      series,
    })),
    equity: equitySeries,
    debts: schedules.map((schedule, i) => ({
      debtId: itemAt(debts, i).id,
      periodsToPayoff: schedule.periodsToPayoff,
      totalInterest: {
        nominal: schedule.totalInterest,
        todaysDollars: sumOf(itemAt(interestToday, i)),
      },
    })),
  };
}
