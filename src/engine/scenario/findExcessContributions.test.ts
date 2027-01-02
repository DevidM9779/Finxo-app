import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { grossPayGoldenCases } from '@/engine/__fixtures__/scenarios';
import { findExcessContributions } from '@/engine/scenario/findExcessContributions';
import { timeline } from '@/engine/scenario/timeline';
import { testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema } from '@/schemas/profile';
import { ChangeSchema } from '@/schemas/scenario';

const parseChanges = (changes: readonly unknown[]) => changes.map((c) => ChangeSchema.parse(c));

describe('findExcessContributions', () => {
  it.each(grossPayGoldenCases)('golden $id', ({ profile, changes, expected }) => {
    expect(
      findExcessContributions(FinancialProfileSchema.parse(profile), parseChanges(changes)),
    ).toEqual(expected);
  });

  it('names only the Earner who is over', () => {
    const [first, second] = [testId(1), testId(2)];
    const account = (id: string, earnerId: string) => ({
      id,
      name: '401(k)',
      type: '401k',
      balance: 0,
      monthlyContribution: 0,
      allocation: { stocksBps: 0, bondsBps: 0, cashBps: 10_000 },
      earnerId,
    });
    const earner = (id: string) => ({
      id,
      name: 'Earner',
      grossMonthlyIncome: 100_000,
      benefitPremiums: 0,
    });
    const profile = FinancialProfileSchema.parse({
      startMonth: '2026-12',
      earners: [earner(first), earner(second)],
      otherIncomes: [],
      expenses: [],
      debts: [],
      accounts: [account(testId(3), first), account(testId(4), second)],
      assets: [],
      assumptions: { filingStatus: 'married-filing-jointly' },
      scenarios: [],
    });
    const change = (id: string, accountId: string, monthlyContribution: number) => ({
      id,
      kind: 'contribution-amount',
      accountId,
      fromPeriod: 2,
      monthlyContribution,
    });

    const result = findExcessContributions(
      profile,
      parseChanges([change(testId(5), testId(3), 100_000), change(testId(6), testId(4), 100_001)]),
    );
    expect(result).toEqual([
      { earnerId: second, fromPeriod: 2, deductions: 100_001, grossMonthlyIncome: 100_000 },
    ]);
  });

  it('is empty exactly when every segment is a valid profile', () => {
    fc.assert(
      fc.property(profileArbitrary({ maxRuns: 100 }), (profile) => {
        const changes = profile.scenarios[0]?.changes ?? [];
        const valid = timeline(profile, changes).every(
          (segment) => FinancialProfileSchema.safeParse(segment.profile).success,
        );
        expect(findExcessContributions(profile, changes).length === 0).toBe(valid);
      }),
    );
  });
});
