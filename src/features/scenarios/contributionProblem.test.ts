import { describe, expect, it } from 'vitest';

import { grossPayGoldenCases } from '@/engine/__fixtures__/scenarios';
import {
  contributionSaveProblem,
  contributionScreenProblems,
} from '@/features/scenarios/contributionProblem';
import { testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import { ChangeSchema } from '@/schemas/scenario';

/** A golden gross pay case with its Changes stored, as a Save would leave it. */
function caseProfile(id: string): FinancialProfile {
  const golden = grossPayGoldenCases.find((candidate) => candidate.id === id);
  const profile = FinancialProfileSchema.parse(golden?.profile);
  return {
    ...profile,
    scenarios: [
      {
        id: testId(600),
        name: 'My scenario',
        changes: (golden?.changes ?? []).map((change) => ChangeSchema.parse(change)),
      },
    ],
  };
}

const [id401k, hsaId, roth401kId] = [testId(502), testId(503), testId(504)];

describe('contributionSaveProblem (AC-9)', () => {
  it('writes the sentence for E2 and E3', () => {
    expect(contributionSaveProblem(caseProfile('E2'), id401k)).toBe(
      'That is more than gross pay allows: $5,000.01 a month before tax from December 2026, with a gross pay of $5,000.00 (You).',
    );
    expect(contributionSaveProblem(caseProfile('E3'), hsaId)).toBe(
      'That is more than gross pay allows: $5,050.00 a month before tax from December 2027, with a gross pay of $5,000.00 (You).',
    );
  });

  it('is null without an excess', () => {
    expect(contributionSaveProblem(caseProfile('E1'), id401k)).toBeNull();
    expect(contributionSaveProblem({ ...caseProfile('E2'), scenarios: [] }, id401k)).toBeNull();
  });

  it('only looks at the Earner whose paycheck funds the Account', () => {
    const profile = caseProfile('E2');
    const spouse = { id: testId(520), name: 'Sam', grossMonthlyIncome: 0, benefitPremiums: 0 };
    const two = {
      ...profile,
      earners: [...profile.earners, spouse],
      accounts: profile.accounts.map((account) =>
        account.id === roth401kId ? { ...account, earnerId: spouse.id } : account,
      ),
    } as FinancialProfile;
    expect(contributionSaveProblem(two, roth401kId)).toBeNull();
    expect(contributionSaveProblem(two, id401k)).not.toBeNull();
  });
});

describe('contributionScreenProblems (AC-10)', () => {
  it('writes the sentence for E2 and E3', () => {
    expect(contributionScreenProblems(caseProfile('E2'))).toEqual([
      'From December 2026, contributions before tax and benefit premiums add up to $5,000.01 a month, more than the gross pay of $5,000.00 (You). Lower or remove a contribution to see the comparison.',
    ]);
    expect(contributionScreenProblems(caseProfile('E3'))).toEqual([
      'From December 2027, contributions before tax and benefit premiums add up to $5,050.00 a month, more than the gross pay of $5,000.00 (You). Lower or remove a contribution to see the comparison.',
    ]);
  });

  it('is empty without an excess', () => {
    expect(contributionScreenProblems(caseProfile('E4'))).toEqual([]);
  });
});

describe('contributions too large to add up (EC-21)', () => {
  const profile: FinancialProfile = {
    ...caseProfile('E2'),
    scenarios: [
      {
        id: testId(600),
        name: 'My scenario',
        changes: [id401k, hsaId].map((accountId, index) =>
          ChangeSchema.parse({
            id: testId(610 + index),
            kind: 'contribution-amount',
            accountId,
            fromPeriod: 0,
            monthlyContribution: 5_000_000_000_000_000,
          }),
        ),
      },
    ],
  };

  it('says so instead of throwing, at a Save and on the screen', () => {
    expect(contributionSaveProblem(profile, id401k)).toBe('That amount is too large to estimate.');
    expect(contributionScreenProblems(profile)).toEqual(['That amount is too large to estimate.']);
  });
});
