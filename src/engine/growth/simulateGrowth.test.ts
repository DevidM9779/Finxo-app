import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { growthDatasets, growthGoldenCases } from '@/engine/__fixtures__/growth';
import { addCents, cents } from '@/engine/money';
import {
  GrowthProjectionSchema,
  GrowthSimulationInputSchema,
  type AccountGrowthInput,
  type GrowthProjection,
  type GrowthSeries,
  type GrowthSimulationInput,
} from '@/schemas/growth';
import { HistoricalReturnsSchema, type HistoricalReturns } from '@/schemas/returns';

import { simulateGrowth } from './simulateGrowth';

const zeroReturns = HistoricalReturnsSchema.parse(growthDatasets.zeroReturns);
const varying = HistoricalReturnsSchema.parse(growthDatasets.varying);

/** Runs a golden case and checks every sampled Period, in both views, per Account and in total. */
function expectGolden(id: string): GrowthProjection {
  const golden = growthGoldenCases.find((c) => c.id === id);
  if (!golden || golden.dataset === 'bundled') {
    throw new Error(`No synthetic golden case ${id}`);
  }
  const input = GrowthSimulationInputSchema.parse(golden.input);
  const dataset = HistoricalReturnsSchema.parse(growthDatasets[golden.dataset]);
  const projection = simulateGrowth(input, dataset);

  expect(projection.accounts).toHaveLength(input.accounts.length);
  const expectedSeries = [...golden.expected.accounts, golden.expected.total];
  [...projection.accounts, projection.total].forEach((series, i) => {
    expect(series.nominal).toHaveLength(input.horizonPeriods);
    expect(series.todaysDollars).toHaveLength(input.horizonPeriods);
    for (const { period, nominal, todaysDollars } of expectedSeries[i] ?? []) {
      expect(series.nominal[period]).toEqual(nominal);
      expect(series.todaysDollars[period]).toEqual(todaysDollars);
    }
  });
  return projection;
}

describe('simulateGrowth: golden cases', () => {
  it('G1: a lump sum at a constant 6% (AC-4, AC-6)', () => {
    const { total } = expectGolden('G1');
    expect(total.nominal).toEqual(total.todaysDollars); // no inflation (EC-11)
  });

  it('G2: monthly contributions at a constant 6% match the annuity formula (AC-5)', () => {
    const { total } = expectGolden('G2');
    expect(total.nominal).toEqual(total.todaysDollars); // no inflation (EC-11)
  });

  it('G3: zero real returns keep their purchasing power (AC-13)', () => {
    expectGolden('G3');
  });

  it.each(['G4', 'G5'])('%s: adds the EmployerMatch every Period (AC-9, AC-10)', (id) => {
    expectGolden(id);
  });

  it('G6: without ContributionGrowth, contributions keep up with inflation (AC-8)', () => {
    const { total } = expectGolden('G6');
    const cumulative = total.todaysDollars.map((row) => row.cumulativeContributions);
    expect(cumulative.map((value, i) => value - (cumulative[i - 1] ?? 0))).toEqual(
      Array.from({ length: 360 }, () => 49_877),
    );
  });

  it('G7: with ContributionGrowth 0, contributions stay fixed in Nominal dollars (AC-8)', () => {
    expectGolden('G7');
  });

  it('G8: two Accounts on varying returns, 3-year blocks (AC-11, AC-12, AC-17, EC-10)', () => {
    // ContributionGrowth is 4%, so the pay behind the EmployerMatch grows too (AC-11).
    expectGolden('G8');
  });
});

describe('simulateGrowth: edge cases', () => {
  const emptyAccount = {
    account: {
      type: 'brokerage',
      balance: 0,
      monthlyContribution: 0,
      allocation: { stocksBps: 10_000, bondsBps: 0, cashBps: 0 },
    },
  };

  it('an empty Account stays at 0 / 0 / 0, never -0 (EC-1)', () => {
    const input = GrowthSimulationInputSchema.parse({
      accounts: [emptyAccount],
      horizonPeriods: 24,
      assumptions: { runs: 100 },
      seed: 1,
    });
    const { total } = simulateGrowth(input, varying);
    for (const row of [...total.nominal, ...total.todaysDollars]) {
      expect(row).toEqual({
        period: row.period,
        balance: { p10: 0, p50: 0, p90: 0 },
        cumulativeContributions: 0,
        cumulativeEmployerMatch: 0,
      });
    }
  });

  it.each([1, 600])('a Horizon of %d gives that many rows (EC-2)', (horizonPeriods) => {
    const input = GrowthSimulationInputSchema.parse({
      accounts: [{ account: { ...emptyAccount.account, balance: 1_000_000 } }],
      horizonPeriods,
      assumptions: { runs: 100 },
      seed: 1,
    });
    const projection = simulateGrowth(input, varying);
    expect(projection.total.nominal.map((row) => row.period)).toEqual(
      Array.from({ length: horizonPeriods }, (_, period) => period),
    );
    expect(GrowthProjectionSchema.safeParse(projection).success).toBe(true);
  });

  it.each([
    ['no contribution', 0, 500_000, 0, 0],
    ['no pay', 50_000, 0, 50_000, 0],
    ['a contribution above the last tier', 50_000, 500_000, 50_000, 15_000],
  ])('%s (EC-3, EC-4)', (_label, monthlyContribution, grossMonthlyIncome, contributed, matched) => {
    const input = GrowthSimulationInputSchema.parse({
      accounts: [
        {
          account: {
            ...emptyAccount.account,
            type: '401k',
            monthlyContribution,
            employerMatch: { tiers: [{ matchRateBps: 5_000, payShareBps: 600 }] },
          },
          grossMonthlyIncome,
        },
      ],
      horizonPeriods: 1,
      assumptions: { inflationBps: 0, runs: 100 },
      seed: 1,
    });
    expect(simulateGrowth(input, zeroReturns).total.nominal).toEqual([
      {
        period: 0,
        balance: {
          p10: contributed + matched,
          p50: contributed + matched,
          p90: contributed + matched,
        },
        cumulativeContributions: contributed,
        cumulativeEmployerMatch: matched,
      },
    ]);
  });
});

/** 20–30 years with returns from −90% to +100% and CPI that rises and falls. */
const arbitraryReturn = fc.integer({ min: -9_000, max: 10_000 });
const arbitraryDataset = fc
  .array(
    fc.record({
      stocksBps: arbitraryReturn,
      bondsBps: arbitraryReturn,
      cashBps: arbitraryReturn,
      cpiThousandths: fc.integer({ min: 80_000, max: 120_000 }),
    }),
    { minLength: 20, maxLength: 30 },
  )
  .map((years): HistoricalReturns => ({
    baseCpi: { year: 2000, cpiThousandths: 100_000 },
    years: years.map((year, i) => ({ year: 2001 + i, ...year })),
  }));

const arbitraryAllocation = fc
  .tuple(fc.integer({ min: 0, max: 10_000 }), fc.integer({ min: 0, max: 10_000 }))
  .map(([a, b]) => ({
    stocksBps: Math.min(a, b),
    bondsBps: Math.abs(a - b),
    cashBps: 10_000 - Math.max(a, b),
  }));

/** A 401(k), with an EmployerMatch of 1–3 tiers or without one. */
const arbitraryAccount = fc
  .record({
    balance: fc.integer({ min: 0, max: 1_000_000_000 }),
    monthlyContribution: fc.integer({ min: 0, max: 1_000_000 }),
    allocation: arbitraryAllocation,
    tiers: fc.array(
      fc.record({
        matchRateBps: fc.integer({ min: 1, max: 20_000 }),
        payShareBps: fc.integer({ min: 1, max: 3_333 }),
      }),
      { maxLength: 3 },
    ),
    grossMonthlyIncome: fc.integer({ min: 0, max: 2_000_000 }),
  })
  .map(
    ({
      balance,
      monthlyContribution,
      allocation,
      tiers,
      grossMonthlyIncome,
    }): AccountGrowthInput => ({
      account: {
        type: '401k',
        balance: cents(balance),
        monthlyContribution: cents(monthlyContribution),
        allocation,
        ...(tiers.length > 0 && { employerMatch: { tiers } }),
      },
      grossMonthlyIncome: cents(grossMonthlyIncome),
    }),
  );

const arbitraryRate = fc.integer({ min: 0, max: 2_000 });

/** 100 runs and at most 3 years keep each property fast. */
const arbitraryInput = fc
  .record({
    accounts: fc.array(arbitraryAccount, { minLength: 1, maxLength: 3 }),
    horizonPeriods: fc.integer({ min: 1, max: 36 }),
    inflationBps: arbitraryRate,
    contributionGrowthBps: fc.option(arbitraryRate, { nil: undefined }),
    blockYears: fc.integer({ min: 1, max: 20 }),
    seed: fc.integer({ min: 0, max: 4_294_967_295 }),
  })
  .map(({ accounts, horizonPeriods, seed, ...assumptions }): GrowthSimulationInput => ({
    accounts,
    horizonPeriods,
    assumptions: { ...assumptions, runs: 100 },
    seed,
  }));

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value) as unknown[]) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }
  return value;
}

const firstRows = (series: GrowthSeries, count: number): GrowthSeries => ({
  todaysDollars: series.todaysDollars.slice(0, count),
  nominal: series.nominal.slice(0, count),
});

describe('simulateGrowth: invariants (properties)', () => {
  it('gives ordered, non-negative Cents that parse with GrowthProjectionSchema (AC-14, AC-18, EC-8)', () => {
    fc.assert(
      fc.property(arbitraryInput, arbitraryDataset, (input, dataset) => {
        const projection = simulateGrowth(input, dataset);
        expect(GrowthProjectionSchema.safeParse(projection).success).toBe(true);
      }),
    );
  });

  it('the total adds up the Accounts’ cumulative inflows, in both views (AC-14)', () => {
    fc.assert(
      fc.property(arbitraryInput, arbitraryDataset, (input, dataset) => {
        const { accounts, total } = simulateGrowth(input, dataset);
        for (const view of ['todaysDollars', 'nominal'] as const) {
          total[view].forEach((row, period) => {
            const rows = accounts.map((series) => series[view][period]);
            const sumOf = (field: 'cumulativeContributions' | 'cumulativeEmployerMatch') =>
              rows.reduce((sum, r) => sum + (r?.[field] ?? Number.NaN), 0);
            expect(row.cumulativeContributions).toBe(sumOf('cumulativeContributions'));
            expect(row.cumulativeEmployerMatch).toBe(sumOf('cumulativeEmployerMatch'));
          });
        }
      }),
    );
  });

  it('with one Account, the total equals that Account (AC-14)', () => {
    fc.assert(
      fc.property(arbitraryInput, arbitraryDataset, (input, dataset) => {
        const { accounts, total } = simulateGrowth(
          { ...input, accounts: input.accounts.slice(0, 1) },
          dataset,
        );
        expect(accounts).toEqual([total]);
      }),
    );
  });

  it('equal inputs give equal results, and nothing is mutated (AC-15)', () => {
    fc.assert(
      fc.property(arbitraryInput, arbitraryDataset, (input, dataset) => {
        const frozen = simulateGrowth(
          deepFreeze(structuredClone(input)),
          deepFreeze(structuredClone(dataset)),
        );
        expect(simulateGrowth(input, dataset)).toEqual(frozen);
      }),
    );
  });

  it('a shorter Horizon gives the first rows of a longer one (AC-16)', () => {
    fc.assert(
      fc.property(
        arbitraryInput,
        arbitraryDataset,
        fc.integer({ min: 1, max: 24 }),
        (input, dataset, extraPeriods) => {
          const { horizonPeriods } = input;
          const short = simulateGrowth(input, dataset);
          const long = simulateGrowth(
            { ...input, horizonPeriods: horizonPeriods + extraPeriods },
            dataset,
          );
          expect(short.total).toEqual(firstRows(long.total, horizonPeriods));
          expect(short.accounts).toEqual(long.accounts.map((s) => firstRows(s, horizonPeriods)));
        },
      ),
    );
  });

  it('adding, removing or editing one Account never changes another (AC-16)', () => {
    fc.assert(
      fc.property(
        arbitraryInput,
        arbitraryDataset,
        arbitraryAccount,
        arbitraryAccount,
        (input, dataset, first, second) => {
          const alone = simulateGrowth(input, dataset).accounts;
          const withFirst = simulateGrowth(
            { ...input, accounts: [first, ...input.accounts] },
            dataset,
          );
          const withSecond = simulateGrowth(
            { ...input, accounts: [second, ...input.accounts] },
            dataset,
          );
          expect(withFirst.accounts.slice(1)).toEqual(alone);
          expect(withSecond.accounts.slice(1)).toEqual(alone);
        },
      ),
    );
  });

  it('raising a contribution never lowers any percentile (AC-16)', () => {
    fc.assert(
      fc.property(
        arbitraryInput,
        arbitraryDataset,
        fc.integer({ min: 1, max: 1_000_000 }),
        (input, dataset, extra) => {
          const [first, ...others] = input.accounts;
          if (!first) {
            throw new Error('Expected at least one Account');
          }
          const { account } = first;
          const monthlyContribution = addCents(account.monthlyContribution, cents(extra));
          const raised = simulateGrowth(
            {
              ...input,
              accounts: [{ ...first, account: { ...account, monthlyContribution } }, ...others],
            },
            dataset,
          );
          const before = simulateGrowth(input, dataset);
          const pairs = [
            [before.total, raised.total],
            [before.accounts[0], raised.accounts[0]],
          ] as const;
          for (const [low, high] of pairs) {
            for (const view of ['todaysDollars', 'nominal'] as const) {
              low?.[view].forEach(({ balance }, period) => {
                const higher = high?.[view][period]?.balance;
                expect(higher?.p10).toBeGreaterThanOrEqual(balance.p10);
                expect(higher?.p50).toBeGreaterThanOrEqual(balance.p50);
                expect(higher?.p90).toBeGreaterThanOrEqual(balance.p90);
              });
            }
          }
        },
      ),
    );
  });

  it('both views are equal at 0 inflation (EC-11)', () => {
    fc.assert(
      fc.property(arbitraryInput, arbitraryDataset, (input, dataset) => {
        const { accounts, total } = simulateGrowth(
          { ...input, assumptions: { ...input.assumptions, inflationBps: 0 } },
          dataset,
        );
        for (const series of [...accounts, total]) {
          expect(series.todaysDollars).toEqual(series.nominal);
        }
      }),
    );
  });
});

describe('simulateGrowth: extreme markets and amounts', () => {
  const growing = HistoricalReturnsSchema.parse(growthDatasets.constantStocks);
  const stocksInput = (balances: number[], horizonPeriods: number) =>
    GrowthSimulationInputSchema.parse({
      accounts: balances.map((balance) => ({
        account: {
          type: 'brokerage',
          balance,
          monthlyContribution: 0,
          allocation: { stocksBps: 10_000, bondsBps: 0, cashBps: 0 },
        },
      })),
      horizonPeriods,
      assumptions: { inflationBps: 0, runs: 100 },
      seed: 1,
    });

  it('50 years of −90% shrink a balance to almost nothing, never below 0 (EC-8)', () => {
    const crashes = HistoricalReturnsSchema.parse({
      ...growing,
      years: growing.years.map((year) => ({ ...year, stocksBps: -9_000 })),
    });
    const { nominal } = simulateGrowth(stocksInput([1_000_000], 600), crashes).total;
    const medians = nominal.map((row) => row.balance.p50);
    medians.forEach((median, i) => {
      expect(median).toBeGreaterThanOrEqual(0);
      expect(median).toBeLessThanOrEqual(medians[i - 1] ?? 1_000_000);
    });
    // By hand: −90% after 12 Periods leaves about 100,000 Cents (monthly rounding aside).
    expect(Math.abs((medians[11] ?? Number.NaN) - 100_000)).toBeLessThanOrEqual(10);
    expect(medians[599]).toBeLessThanOrEqual(5);
  });

  it('throws a RangeError instead of losing precision (EC-7)', () => {
    const nearLimit = Number.MAX_SAFE_INTEGER - 1;
    expect(() => simulateGrowth(stocksInput([nearLimit], 1), growing)).toThrow(RangeError);
  });

  it('throws a RangeError when only the total leaves the safe range (EC-7)', () => {
    const half = Math.ceil(Number.MAX_SAFE_INTEGER / 2);
    expect(() => simulateGrowth(stocksInput([half], 1), growing)).not.toThrow();
    expect(() => simulateGrowth(stocksInput([half, half], 1), growing)).toThrow(RangeError);
  });
});
