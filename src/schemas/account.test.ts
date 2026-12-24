import { describe, expect, it } from 'vitest';

import {
  AccountSchema,
  AccountTypeSchema,
  AllocationSchema,
  EmployerMatchSchema,
} from '@/schemas/account';

/** A valid Account without an EmployerMatch; tests override single fields. */
const account = {
  type: '401k',
  balance: 2_500_000,
  monthlyContribution: 50_000,
  allocation: { stocksBps: 8_000, bondsBps: 2_000, cashBps: 0 },
};

/** 50% of contributions up to 6% of pay. */
const employerMatch = { tiers: [{ matchRateBps: 5_000, payShareBps: 600 }] };

const accountTypes = ['401k', 'roth-401k', 'ira', 'roth-ira', 'hsa', 'brokerage', 'savings'];

describe('AccountTypeSchema', () => {
  it('has exactly the 7 AccountTypes (AC-19)', () => {
    expect(AccountTypeSchema.options).toEqual(accountTypes);
  });

  it.each(accountTypes)('an Account may be a %s', (type) => {
    expect(AccountSchema.safeParse({ ...account, type }).success).toBe(true);
  });

  it('rejects an unknown AccountType', () => {
    expect(AccountSchema.safeParse({ ...account, type: 'pension' }).success).toBe(false);
  });
});

describe('AllocationSchema', () => {
  it.each([
    [10_000, 0, 0],
    [0, 0, 10_000],
    [6_000, 3_000, 1_000],
  ])('accepts %d / %d / %d', (stocksBps, bondsBps, cashBps) => {
    expect(AllocationSchema.safeParse({ stocksBps, bondsBps, cashBps }).success).toBe(true);
  });

  it.each([
    ['9,999', 5_999, 3_000, 1_000],
    ['10,001', 6_001, 3_000, 1_000],
  ])('rejects a sum of %s (EC-14)', (_sum, stocksBps, bondsBps, cashBps) => {
    const result = AllocationSchema.safeParse({ stocksBps, bondsBps, cashBps });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      'Allocation must add up to 100%.',
    ]);
  });

  it('rejects negative and fractional shares, even when they sum to 10,000 (EC-14)', () => {
    expect(
      AllocationSchema.safeParse({ stocksBps: 11_000, bondsBps: -1_000, cashBps: 0 }).success,
    ).toBe(false);
    expect(
      AllocationSchema.safeParse({ stocksBps: 5_000.5, bondsBps: 4_999.5, cashBps: 0 }).success,
    ).toBe(false);
  });
});

describe('EmployerMatchSchema', () => {
  const tier = { matchRateBps: 5_000, payShareBps: 100 };
  const tiers = (count: number) => ({ tiers: Array.from({ length: count }, () => tier) });
  const oneTier = (overrides: Partial<typeof tier>) => ({ tiers: [{ ...tier, ...overrides }] });

  it.each([1, 2, 3])('accepts %d tier(s)', (count) => {
    expect(EmployerMatchSchema.safeParse(tiers(count)).success).toBe(true);
  });

  it.each([0, 4])('rejects %d tiers (EC-14)', (count) => {
    expect(EmployerMatchSchema.safeParse(tiers(count)).success).toBe(false);
  });

  it('accepts tiers covering 100% of pay, but not more (EC-14)', () => {
    const covering = (second: number) => ({
      tiers: [
        { ...tier, payShareBps: 6_000 },
        { ...tier, payShareBps: second },
      ],
    });
    expect(EmployerMatchSchema.safeParse(covering(4_000)).success).toBe(true);
    const result = EmployerMatchSchema.safeParse(covering(4_001));
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      "Match tiers can't cover more than 100% of pay.",
    ]);
  });

  it.each([1, 20_000])('accepts matchRateBps %d', (matchRateBps) => {
    expect(EmployerMatchSchema.safeParse(oneTier({ matchRateBps })).success).toBe(true);
  });

  it.each([0, 20_001, 50.5])('rejects matchRateBps %d', (matchRateBps) => {
    expect(EmployerMatchSchema.safeParse(oneTier({ matchRateBps })).success).toBe(false);
  });

  it.each([1, 10_000])('accepts payShareBps %d', (payShareBps) => {
    expect(EmployerMatchSchema.safeParse(oneTier({ payShareBps })).success).toBe(true);
  });

  it.each([0, 10_001, 50.5])('rejects payShareBps %d', (payShareBps) => {
    expect(EmployerMatchSchema.safeParse(oneTier({ payShareBps })).success).toBe(false);
  });
});

describe('AccountSchema', () => {
  it.each(['401k', 'roth-401k'])('accepts an employerMatch on a %s', (type) => {
    const matched = { ...account, type, employerMatch };
    expect(AccountSchema.parse(matched)).toEqual(matched);
  });

  it.each(['ira', 'roth-ira', 'hsa', 'brokerage', 'savings'])(
    'rejects an employerMatch on a %s (EC-14)',
    (type) => {
      const result = AccountSchema.safeParse({ ...account, type, employerMatch });
      expect(result.success).toBe(false);
      expect(result.error?.issues).toEqual([
        expect.objectContaining({
          path: ['employerMatch'],
          message: 'Only 401(k) accounts can have an employer match.',
        }),
      ]);
    },
  );

  it.each(['balance', 'monthlyContribution'])('accepts a %s of 0', (field) => {
    expect(AccountSchema.safeParse({ ...account, [field]: 0 }).success).toBe(true);
  });

  it.each([
    ['balance', -1],
    ['balance', 1.5],
    ['balance', '2500000'],
    ['monthlyContribution', -1],
    ['monthlyContribution', 1.5],
    ['monthlyContribution', '50000'],
  ])('rejects a %s of %j (EC-14)', (field, value) => {
    expect(AccountSchema.safeParse({ ...account, [field]: value }).success).toBe(false);
  });

  it('accepts a very large contribution: affordability and IRS limits are not checked (EC-5)', () => {
    expect(AccountSchema.safeParse({ ...account, monthlyContribution: 100_000_000 }).success).toBe(
      true,
    );
  });
});
