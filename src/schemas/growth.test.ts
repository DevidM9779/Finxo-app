import { describe, expect, it } from 'vitest';

import {
  AccountGrowthInputSchema,
  BandSchema,
  GrowthAssumptionsSchema,
  GrowthProjectionSchema,
  GrowthSimulationInputSchema,
  SignedBandSchema,
} from '@/schemas/growth';

/** A valid 401(k) with an EmployerMatch, and the pay it is based on. */
const matchedAccount = {
  account: {
    type: '401k',
    balance: 2_500_000,
    monthlyContribution: 50_000,
    allocation: { stocksBps: 8_000, bondsBps: 2_000, cashBps: 0 },
    employerMatch: { tiers: [{ matchRateBps: 5_000, payShareBps: 600 }] },
  },
  grossMonthlyIncome: 500_000,
};

/** A valid savings Account without a match. */
const savings = {
  account: {
    type: 'savings',
    balance: 1_000_000,
    monthlyContribution: 20_000,
    allocation: { stocksBps: 0, bondsBps: 0, cashBps: 10_000 },
  },
};

/** A valid growth input; tests override single fields. */
const input = {
  accounts: [matchedAccount, savings],
  horizonPeriods: 360,
  assumptions: {},
  seed: 1,
};

const acceptsInput = (overrides: Record<string, unknown>) =>
  GrowthSimulationInputSchema.safeParse({ ...input, ...overrides }).success;

describe('BandSchema', () => {
  it.each([
    [1, 2, 3],
    [5, 5, 5],
    [0, 0, 0],
  ])('accepts %d / %d / %d', (p10, p50, p90) => {
    expect(BandSchema.parse({ p10, p50, p90 })).toEqual({ p10, p50, p90 });
  });

  it.each([
    ['p10 > p50', 3, 2, 4],
    ['p50 > p90', 1, 5, 4],
    ['a negative value', -1, 2, 3],
    ['a fractional value', 1, 2.5, 3],
  ])('rejects %s (AC-14)', (_label, p10, p50, p90) => {
    expect(BandSchema.safeParse({ p10, p50, p90 }).success).toBe(false);
  });
});

describe('SignedBandSchema (spec 007)', () => {
  it('accepts negative values in order', () => {
    const band = { p10: -3, p50: 0, p90: 5 };
    expect(SignedBandSchema.parse(band)).toEqual(band);
  });

  it.each([
    ['the wrong order', 5, 0, -3],
    ['a fractional value', -1.5, 0, 1],
  ])('rejects %s', (_label, p10, p50, p90) => {
    expect(SignedBandSchema.safeParse({ p10, p50, p90 }).success).toBe(false);
  });
});

describe('GrowthAssumptionsSchema', () => {
  it('defaults to 3% inflation, 1,000 runs and 5-year blocks (AC-19)', () => {
    const assumptions = GrowthAssumptionsSchema.parse({});
    expect(assumptions).toEqual({ inflationBps: 300, runs: 1_000, blockYears: 5 });
    // Missing means "equal to inflation": the schema must not fill it in.
    expect(assumptions).not.toHaveProperty('contributionGrowthBps');
  });

  it.each([
    ['inflationBps', 0, 2_000],
    ['contributionGrowthBps', 0, 2_000],
    ['runs', 100, 10_000],
    ['blockYears', 1, 20],
  ])('accepts %s from %d to %d and nothing beyond (AC-19)', (field, min, max) => {
    const accepts = (value: number) =>
      GrowthAssumptionsSchema.safeParse({ [field]: value }).success;
    expect([min - 1, min, max, max + 1].map(accepts)).toEqual([false, true, true, false]);
    expect(accepts(min + 0.5)).toBe(false);
  });
});

describe('AccountGrowthInputSchema', () => {
  it('rejects an employerMatch without grossMonthlyIncome (EC-14)', () => {
    const result = AccountGrowthInputSchema.safeParse({ account: matchedAccount.account });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['grossMonthlyIncome']]);
  });

  it('accepts a grossMonthlyIncome of 0 with an employerMatch (EC-3)', () => {
    expect(
      AccountGrowthInputSchema.safeParse({ ...matchedAccount, grossMonthlyIncome: 0 }).success,
    ).toBe(true);
  });

  it('accepts a contribution above pay (EC-5)', () => {
    const account = { ...matchedAccount.account, monthlyContribution: 500_001 };
    expect(AccountGrowthInputSchema.safeParse({ ...matchedAccount, account }).success).toBe(true);
  });

  it.each([-1, 1.5, '500000'])(
    'rejects a grossMonthlyIncome of %j (EC-14)',
    (grossMonthlyIncome) => {
      expect(
        AccountGrowthInputSchema.safeParse({ ...matchedAccount, grossMonthlyIncome }).success,
      ).toBe(false);
    },
  );
});

describe('GrowthSimulationInputSchema', () => {
  it('accepts a valid input and fills in the Assumptions', () => {
    expect(GrowthSimulationInputSchema.parse(input)).toEqual({
      ...input,
      assumptions: { inflationBps: 300, runs: 1_000, blockYears: 5 },
    });
  });

  it.each([
    ['seed', 0, 4_294_967_295],
    ['horizonPeriods', 1, 600],
  ])('accepts %s from %d to %d and nothing beyond (AC-19)', (field, min, max) => {
    const accepts = (value: number) => acceptsInput({ [field]: value });
    expect([min - 1, min, max, max + 1].map(accepts)).toEqual([false, true, true, false]);
    expect(accepts(min + 0.5)).toBe(false);
  });

  it('accepts 1 to 20 Accounts and nothing beyond (AC-19, EC-14)', () => {
    const accepts = (count: number) =>
      acceptsInput({ accounts: Array.from({ length: count }, () => savings) });
    expect([0, 1, 20, 21].map(accepts)).toEqual([false, true, true, false]);
  });
});

describe('GrowthProjectionSchema', () => {
  const row = (period: number) => ({
    period,
    balance: { p10: 1, p50: 2, p90: 3 },
    cumulativeContributions: 4,
    cumulativeEmployerMatch: 5,
  });
  const series = (count: number) => {
    const rows = Array.from({ length: count }, (_, period) => row(period));
    return { todaysDollars: rows, nominal: rows };
  };

  it('accepts a series per Account and one for the total', () => {
    const projection = { accounts: [series(2), series(2)], total: series(2) };
    expect(GrowthProjectionSchema.parse(projection)).toEqual(projection);
  });

  it('rejects more than 600 rows', () => {
    expect(
      GrowthProjectionSchema.safeParse({ accounts: [series(1)], total: series(601) }).success,
    ).toBe(false);
  });
});
