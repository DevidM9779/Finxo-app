import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { growthDatasets } from '@/engine/__fixtures__/growth';
import { projectionGoldenCases } from '@/engine/__fixtures__/projections';
import { simulateAccounts } from '@/engine/growth/simulateAccounts';
import { simulateGrowth } from '@/engine/growth/simulateGrowth';
import { simulateDebt } from '@/engine/loans/simulateDebt';
import { cents } from '@/engine/money';
import { toDebtInput, toGrowthInput } from '@/engine/profileInputs';
import { spareCash } from '@/engine/scenario/spareCash';
import { spareCashAccount } from '@/engine/scenario/spareCashAccount';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema } from '@/schemas/profile';
import type { GrowthSimulationInput } from '@/schemas/growth';
import { HistoricalReturnsSchema } from '@/schemas/returns';

const varying = HistoricalReturnsSchema.parse(growthDatasets.varying);
const zero = { p10: 0, p50: 0, p90: 0 };

/** The growth input of any profile that has an Account. */
const arbitraryInput: fc.Arbitrary<GrowthSimulationInput> = fc
  .tuple(
    profileArbitrary({ maxRuns: 100 }),
    fc.integer({ min: 1, max: 30 }),
    fc.integer({ min: 0, max: 1_000 }),
  )
  .map(([profile, horizonPeriods, seed]) => toGrowthInput(profile, { horizonPeriods, seed }))
  .filter((input) => input !== null);

describe('simulateAccounts without a cash flow', () => {
  it('is simulateGrowth, with no UncoveredShortfall', () => {
    fc.assert(
      fc.property(arbitraryInput, (input) => {
        const { projection, net, uncoveredShortfall } = simulateAccounts(input, varying);
        expect(projection).toEqual(simulateGrowth(input, varying));
        expect(net).toEqual(projection.total.nominal.map(({ balance }) => balance));
        expect(uncoveredShortfall).toEqual(net.map(() => zero));
      }),
      { numRuns: 30 },
    );
  });
});

const zeroReturns = HistoricalReturnsSchema.parse(growthDatasets.zeroReturns);
const constantStocks = HistoricalReturnsSchema.parse(growthDatasets.constantStocks);
const allCash = { stocksBps: 0, bondsBps: 0, cashBps: 10_000 };

const savings = (balance: number) => ({
  account: {
    type: 'savings' as const,
    balance: cents(balance),
    monthlyContribution: cents(0),
    allocation: allCash,
  },
});

/** An input with one Account that is 100% stocks, at a constant 6% with no inflation. */
const oneStockAccount = (balance: number, horizonPeriods: number): GrowthSimulationInput => ({
  accounts: [
    {
      account: {
        ...savings(balance).account,
        allocation: { stocksBps: 10_000, bondsBps: 0, cashBps: 0 },
      },
    },
  ],
  horizonPeriods,
  assumptions: { inflationBps: 0, runs: 100, blockYears: 5 },
  seed: 1,
});

/** `amounts` flows into or out of Account `accountIndex`. */
const flowOf = (amounts: number[], accountIndex = 0) => ({
  accountIndex,
  amounts: amounts.map(cents),
});

describe('simulateAccounts with a cash flow', () => {
  // Golden: the reference script of the fixture. P1 needs the bundled data (see `src/workers/`).
  it.each(projectionGoldenCases.filter(({ dataset }) => dataset !== 'bundled'))(
    'golden $id: Accounts and UncoveredShortfall',
    ({ profile: raw, dataset, horizonPeriods, seed, rows }) => {
      const profile = FinancialProfileSchema.parse(raw);
      const receiving = spareCashAccount(profile);
      const input = toGrowthInput(profile, { horizonPeriods, seed });
      const accounts = input?.accounts ?? [];
      const all = receiving ? accounts : [...accounts, savings(0)];
      const accountIndex = receiving ? profile.accounts.indexOf(receiving) : accounts.length;
      const schedules = profile.debts.map((debt) => simulateDebt(toDebtInput(debt, 600)));
      const { runs, blockYears, inflationBps, contributionGrowthBps } = profile.assumptions;

      const result = simulateAccounts(
        {
          accounts: all,
          horizonPeriods,
          assumptions: {
            runs,
            blockYears,
            inflationBps,
            ...(contributionGrowthBps !== undefined && { contributionGrowthBps }),
          },
          seed,
        },
        HistoricalReturnsSchema.parse(growthDatasets[dataset as 'zeroReturns' | 'varying']),
        { accountIndex, amounts: spareCash(profile, taxYear2026, schedules, horizonPeriods) },
      );

      const flat = ([p10, p50, p90]: readonly number[]) => ({ p10, p50, p90 });
      for (const { period, nominal } of rows) {
        expect(result.projection.accounts.map((series) => series.nominal[period]?.balance)).toEqual(
          nominal.per.map(flat),
        );
        expect(result.projection.total.nominal[period]?.balance).toEqual(flat(nominal.held));
        expect(result.uncoveredShortfall[period]).toEqual(flat(nominal.short));
      }
    },
  );

  it('does not grow an Account below 0, and pays it back before it grows again (AC-6)', () => {
    const { projection, net, uncoveredShortfall } = simulateAccounts(
      oneStockAccount(1_000, 6),
      constantStocks,
      flowOf([-500_000, 0, 200_000, 400_000, 0, 0]),
    );
    const balances = projection.accounts[0]?.nominal.map(({ balance }) => balance.p50);
    // 1,000 grows by 5 before 500,000 is taken out. Nothing grows until it is paid back.
    expect(uncoveredShortfall.map(({ p50 }) => p50)).toEqual([498_995, 498_995, 298_995, 0, 0, 0]);
    expect(balances?.slice(0, 4)).toEqual([0, 0, 0, 101_005]);
    expect(balances?.[4]).toBeGreaterThan(101_005);
    expect(net[0]).toEqual({ p10: -498_995, p50: -498_995, p90: -498_995 });
  });

  it('changes nothing with a cash flow of zeros, and never changes other Accounts', () => {
    fc.assert(
      fc.property(
        arbitraryInput,
        fc.nat(),
        fc.array(fc.integer({ min: -1_000_000, max: 1_000_000 }), { maxLength: 30 }),
        (input, pick, amounts) => {
          const index = pick % input.accounts.length;
          const zeros = Array.from({ length: input.horizonPeriods }, () => 0);
          const plain = simulateAccounts(input, varying);
          expect(simulateAccounts(input, varying, flowOf(zeros, index))).toEqual(plain);

          const flow = zeros.map((_, period) => amounts[period] ?? 0);
          const moved = simulateAccounts(input, varying, flowOf(flow, index));
          const others = <T>(list: T[]) => list.filter((_, i) => i !== index);
          expect(others(moved.projection.accounts)).toEqual(others(plain.projection.accounts));
        },
      ),
      { numRuns: 30 },
    );
  });

  it('neither creates nor loses money with 0% returns', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.array(fc.integer({ min: -1_000_000, max: 1_000_000 }), {
          minLength: 1,
          maxLength: 40,
        }),
        (balance, amounts) => {
          const { projection, uncoveredShortfall } = simulateAccounts(
            {
              accounts: [savings(balance)],
              horizonPeriods: amounts.length,
              assumptions: { inflationBps: 0, runs: 100, blockYears: 5 },
              seed: 1,
            },
            zeroReturns,
            flowOf(amounts),
          );
          let expected = balance;
          amounts.forEach((amount, period) => {
            expected += amount;
            const held = projection.accounts[0]?.nominal[period]?.balance.p50 ?? Number.NaN;
            expect(held - (uncoveredShortfall[period]?.p50 ?? Number.NaN)).toBe(expected);
          });
        },
      ),
    );
  });

  it('refuses a cash flow that is shorter than the Horizon', () => {
    expect(() => simulateAccounts(oneStockAccount(0, 3), zeroReturns, flowOf([0]))).toThrow(
      RangeError,
    );
  });
});
