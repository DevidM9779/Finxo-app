import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { isSpareCashType, spareCashAccount } from '@/engine/scenario/spareCashAccount';
import { sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import type { AccountType } from '@/schemas/account';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

const account = (n: number, type: AccountType) => ({
  id: testId(n),
  name: type,
  type,
  balance: 100_000,
  monthlyContribution: 0,
  allocation: { stocksBps: 0, bondsBps: 0, cashBps: 10_000 },
});

const withAccounts = (
  accounts: ReturnType<typeof account>[],
  spareCashAccountId?: string,
): FinancialProfile =>
  FinancialProfileSchema.parse({
    ...sampleProfile,
    accounts,
    assumptions: {
      ...sampleProfile.assumptions,
      ...(spareCashAccountId !== undefined && { spareCashAccountId }),
    },
    scenarios: [],
  });

const chosenId = (profile: FinancialProfile) => spareCashAccount(profile)?.id ?? null;

describe('isSpareCashType', () => {
  it('is true for savings and brokerage only', () => {
    const types: AccountType[] = [
      '401k',
      'roth-401k',
      'ira',
      'roth-ira',
      'hsa',
      'brokerage',
      'savings',
    ];
    expect(types.filter(isSpareCashType)).toEqual(['brokerage', 'savings']);
  });
});

describe('spareCashAccount (AC-5, EC-10)', () => {
  const accounts = [
    account(71, 'ira'),
    account(72, 'brokerage'),
    account(73, 'savings'),
    account(74, 'savings'),
  ];

  it.each([
    ['brokerage', testId(72)],
    ['savings', testId(74)],
  ])('takes a chosen %s Account', (_type, id) => {
    expect(chosenId(withAccounts(accounts, id))).toBe(id);
  });

  it('takes the first savings Account when nothing is chosen', () => {
    expect(chosenId(withAccounts(accounts))).toBe(testId(73));
  });

  it('falls back to the default for a chosen Account of another type (EC-10)', () => {
    expect(chosenId(withAccounts(accounts, testId(71)))).toBe(testId(73));
  });

  it('gives the simulated pot when there is only a brokerage Account and no choice', () => {
    expect(spareCashAccount(withAccounts([account(72, 'brokerage')]))).toBeNull();
  });

  // The golden cases of plan.md. P2 to P4 have no choice; P5 chooses its brokerage Account.
  it.each([
    ['P1', sampleProfile, null],
    ['P2', withAccounts([]), null],
    ['P3', withAccounts([account(73, 'savings')]), testId(73)],
    ['P4', withAccounts([account(73, 'savings')]), testId(73)],
    [
      'P5',
      withAccounts(
        [account(73, 'savings'), account(72, 'brokerage'), account(71, 'roth-ira')],
        testId(72),
      ),
      testId(72),
    ],
  ])('golden %s', (_name, profile, expected) => {
    expect(chosenId(profile)).toBe(expected);
  });

  it('is null or a savings or brokerage Account of the profile, never null with savings', () => {
    fc.assert(
      fc.property(profileArbitrary(), (profile) => {
        const result = spareCashAccount(profile);
        if (result === null) {
          expect(profile.accounts.filter(({ type }) => type === 'savings')).toEqual([]);
        } else {
          expect(profile.accounts).toContain(result);
          expect(['savings', 'brokerage']).toContain(result.type);
        }
      }),
    );
  });
});
