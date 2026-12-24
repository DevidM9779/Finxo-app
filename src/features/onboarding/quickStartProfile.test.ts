import { describe, expect, it } from 'vitest';

import { cents } from '@/engine/money';
import { applyQuickStart, quickStartAnswers } from '@/features/onboarding/quickStartProfile';
import { sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema } from '@/schemas/profile';

const answers = { grossMonthlyIncome: cents(500_000), monthlyHousingExpense: cents(150_050) };

/** Gives out test ids from 101 on. */
function context() {
  let last = 100;
  return {
    startMonth: '2026-12',
    newId: () => {
      last += 1;
      return testId(last);
    },
  };
}

describe('applyQuickStart', () => {
  it('creates a profile with one Earner and one housing Expense (AC-17)', () => {
    const profile = applyQuickStart(null, answers, context());
    expect(profile).toEqual({
      startMonth: '2026-12',
      earners: [{ id: testId(101), name: 'You', grossMonthlyIncome: 500_000, benefitPremiums: 0 }],
      otherIncomes: [],
      expenses: [{ id: testId(102), name: 'Housing', category: 'housing', monthlyAmount: 150_050 }],
      debts: [],
      accounts: [],
      assets: [],
      assumptions: {
        inflationBps: 300,
        runs: 1_000,
        blockYears: 5,
        filingStatus: 'single',
        stateTaxRateBps: 0,
        taxOverrides: {},
        targetAge: 67,
      },
      scenarios: [],
    });
    expect(FinancialProfileSchema.parse(profile)).toEqual(profile);
  });

  it('changes only the first Earner and the first housing Expense (AC-17)', () => {
    const { earners, expenses, ...rest } = sampleProfile;
    const [you] = earners;
    const [housing, ...otherExpenses] = expenses;
    const second = { ...housing, id: testId(50), name: 'Second home' };
    const before = FinancialProfileSchema.parse({
      ...sampleProfile,
      expenses: [...otherExpenses, housing, second],
    });

    expect(applyQuickStart(before, answers, context())).toEqual({
      ...rest,
      earners: [{ ...you, grossMonthlyIncome: 500_000 }],
      expenses: [...otherExpenses, { ...housing, monthlyAmount: 150_050 }, second],
    });
  });

  it('adds a Housing Expense when there is none (EC-24)', () => {
    const before = { ...sampleProfile, expenses: [], scenarios: [] };
    expect(applyQuickStart(before, answers, context()).expenses).toEqual([
      { id: testId(101), name: 'Housing', category: 'housing', monthlyAmount: 150_050 },
    ]);
  });
});

describe('quickStartAnswers', () => {
  it('returns what was applied', () => {
    expect(quickStartAnswers(applyQuickStart(null, answers, context()))).toEqual(answers);
    expect(quickStartAnswers(applyQuickStart(sampleProfile, answers, context()))).toEqual(answers);
  });

  it('gives housing 0 when there is no housing Expense (EC-24)', () => {
    expect(quickStartAnswers({ ...sampleProfile, expenses: [], scenarios: [] })).toEqual({
      grossMonthlyIncome: 800_000,
      monthlyHousingExpense: 0,
    });
  });
});
