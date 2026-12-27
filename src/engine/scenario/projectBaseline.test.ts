import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { debtGoldenCases } from '@/engine/__fixtures__/debts';
import { growthDatasets } from '@/engine/__fixtures__/growth';
import { projectionGoldenCases } from '@/engine/__fixtures__/projections';
import { buildFlowGraph } from '@/engine/cashflow/buildFlowGraph';
import { simulateGrowth } from '@/engine/growth/simulateGrowth';
import { cents } from '@/engine/money';
import { toGrowthInput } from '@/engine/profileInputs';
import { projectBaseline } from '@/engine/scenario/projectBaseline';
import { spareCashAccount } from '@/engine/scenario/spareCashAccount';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import { ProjectionSchema } from '@/schemas/projection';
import { HistoricalReturnsSchema } from '@/schemas/returns';

const zeroReturns = HistoricalReturnsSchema.parse(growthDatasets.zeroReturns);
const varying = HistoricalReturnsSchema.parse(growthDatasets.varying);

const project = (profile: FinancialProfile, horizonPeriods: number, dataset = varying) =>
  projectBaseline({ profile, horizonPeriods, seed: 7 }, taxYear2026, dataset);

/** Every kind of profile, with few runs to keep the properties fast. */
const arbitraryProfile = profileArbitrary({ maxRuns: 100 });
const arbitraryHorizon = fc.integer({ min: 1, max: 30 });
const few = { numRuns: 100 };

const flat = ([p10, p50, p90]: readonly number[]) => ({ p10, p50, p90 });

describe('projectBaseline: golden cases', () => {
  // P1 needs the bundled HistoricalReturns, so its test lives in `src/workers/`.
  it.each(projectionGoldenCases.filter(({ dataset }) => dataset !== 'bundled'))(
    'golden $id, in both views',
    ({ profile: raw, dataset, horizonPeriods, seed, start, debts, rows }) => {
      const profile = FinancialProfileSchema.parse(raw);
      const result = projectBaseline(
        { profile, horizonPeriods, seed },
        taxYear2026,
        HistoricalReturnsSchema.parse(growthDatasets[dataset as 'zeroReturns' | 'varying']),
      );

      expect(ProjectionSchema.parse(result)).toEqual(result);
      expect(result.startingNetWorth).toBe(start);
      expect(result.firstSpareCash).toBe(rows[0]?.spare);
      expect(result.spareCashAccountId).toBe(spareCashAccount(profile)?.id ?? null);
      expect(result.rows.nominal).toHaveLength(horizonPeriods);
      expect(result.rows.todaysDollars).toHaveLength(horizonPeriods);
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
    },
  );
});

describe('projectBaseline: special cases', () => {
  const debtNamed = (id: string) => debtGoldenCases.find((golden) => golden.id === id)?.input.debt;

  it('gives a Debt with balance 0 no Periods and no interest (EC-4)', () => {
    const profile = FinancialProfileSchema.parse({
      ...sampleProfile,
      debts: sampleProfile.debts.map((debt) => ({ ...debt, balance: 0 })),
      scenarios: [],
    });
    for (const debt of project(profile, 12).debts) {
      expect(debt.periodsToPayoff).toBe(0);
      expect(debt.totalInterest).toEqual({ nominal: 0, todaysDollars: 0 });
    }
  });

  it('has no payoff for a Debt that is still owed after 50 years (EC-5, G21)', () => {
    const profile = FinancialProfileSchema.parse({
      ...sampleProfile,
      debts: [{ ...debtNamed('G21'), id: testId(200), name: 'Slow loan' }],
      assets: [],
      scenarios: [],
    });
    const [debt] = project(profile, 12).debts;
    expect(debt?.periodsToPayoff).toBeNull();
    expect(debt?.totalInterest.nominal).toBe(59_997_112);
  });

  it('adds the simulated pot to 20 Accounts that cannot receive SpareCash (EC-12)', () => {
    const profile = FinancialProfileSchema.parse({
      ...sampleProfile,
      accounts: Array.from({ length: 20 }, (_, i) => ({
        id: testId(300 + i),
        name: `IRA ${String(i)}`,
        type: 'ira',
        balance: 1_000,
        monthlyContribution: 0,
        allocation: { stocksBps: 0, bondsBps: 0, cashBps: 10_000 },
      })),
      scenarios: [],
    });
    const result = project(profile, 3);
    expect(result.accounts).toHaveLength(21);
    expect(result.accounts.at(-1)?.accountId).toBeNull();
    expect(result.spareCashAccountId).toBeNull();
  });

  it('simulates only the pot without Accounts, and no Equity without a linked Debt (EC-3)', () => {
    const profile = FinancialProfileSchema.parse({
      ...sampleProfile,
      accounts: [],
      debts: [],
      assets: [{ id: testId(12), name: 'Car', marketValue: 1_800_000 }],
      scenarios: [],
    });
    const result = project(profile, 3);
    expect(result.accounts.map(({ accountId }) => accountId)).toEqual([null]);
    expect(result.debts).toEqual([]);
    expect(result.equity).toEqual([]);
  });

  it('has negative Equity when more is owed than the Asset is worth (EC-6)', () => {
    const profile = FinancialProfileSchema.parse({
      ...sampleProfile,
      assets: sampleProfile.assets.map((asset) => ({ ...asset, marketValue: 1_000_000 })),
    });
    const [home] = project(profile, 3).equity;
    expect(home?.start).toBe(-19_000_000);
    expect(home?.series.todaysDollars[0]).toBeLessThan(0);
  });

  it('throws a RangeError for amounts outside the safe range (EC-13)', () => {
    const profile = FinancialProfileSchema.parse({
      ...sampleProfile,
      assets: [
        { id: testId(11), name: 'Home', marketValue: cents(Number.MAX_SAFE_INTEGER) },
        { id: testId(12), name: 'Car', marketValue: cents(Number.MAX_SAFE_INTEGER) },
      ],
    });
    expect(() => project(profile, 3)).toThrow(RangeError);
  });
});

describe('projectBaseline: properties', () => {
  it('neither creates nor loses money with 0% returns and no inflation', () => {
    fc.assert(
      fc.property(arbitraryProfile, arbitraryHorizon, (generated, horizon) => {
        const profile = FinancialProfileSchema.parse({
          ...generated,
          assumptions: { ...generated.assumptions, inflationBps: 0, contributionGrowthBps: 0 },
        });
        const { nodes } = buildFlowGraph(profile, taxYear2026);
        const perMonth =
          nodes.reduce((sum, node) => {
            if (node.kind === 'pool') {
              return sum + node.amount;
            }
            if (node.kind === 'account') {
              return sum + node.employerMatch + (node.preTax ? node.contribution : 0);
            }
            return sum;
          }, 0) - profile.expenses.reduce((sum, { monthlyAmount }) => sum + monthlyAmount, 0);

        const result = project(profile, horizon, zeroReturns);
        const last = result.rows.nominal.at(-1);
        expect(last?.netWorth.p50).toBe(
          result.startingNetWorth + horizon * perMonth - (last?.cumulativeInterest ?? 0),
        );
      }),
      few,
    );
  });

  it('gives valid Projections, with flat Assets, and changes nothing it was given', () => {
    fc.assert(
      fc.property(arbitraryProfile, arbitraryHorizon, (profile, horizon) => {
        const before = structuredClone(profile);
        const result = project(profile, horizon);
        // The schema checks that every Band is ordered and that no Account is below 0.
        expect(ProjectionSchema.parse(result)).toEqual(result);
        const entered = profile.assets.reduce((sum, { marketValue }) => sum + marketValue, 0);
        expect(result.rows.todaysDollars.map(({ assets }) => assets)).toEqual(
          Array.from({ length: horizon }, () => entered),
        );
        expect(profile).toEqual(before);
      }),
      few,
    );
  });

  it('gives the first rows of a longer Horizon, and the Bands of simulateGrowth (AC-13)', () => {
    fc.assert(
      fc.property(arbitraryProfile, arbitraryHorizon, (profile, horizon) => {
        const short = project(profile, horizon);
        const long = project(profile, horizon + 13);
        expect(short.rows.nominal).toEqual(long.rows.nominal.slice(0, horizon));
        expect(short.rows.todaysDollars).toEqual(long.rows.todaysDollars.slice(0, horizon));
        expect(short.debts).toEqual(long.debts);

        const input = toGrowthInput(profile, { horizonPeriods: horizon, seed: 7 });
        const growth = input ? simulateGrowth(input, varying).accounts : [];
        growth.forEach((series, i) => {
          if (short.accounts[i]?.accountId !== short.spareCashAccountId) {
            expect(short.accounts[i]?.series).toEqual(series);
          }
        });
      }),
      few,
    );
  });

  it('ignores a stored Scenario', () => {
    fc.assert(
      fc.property(arbitraryProfile, arbitraryHorizon, (profile, horizon) => {
        expect(project(profile, horizon)).toEqual(project({ ...profile, scenarios: [] }, horizon));
      }),
      { numRuns: 30 },
    );
  });
});
