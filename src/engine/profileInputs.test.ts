import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { debtGoldenCases } from '@/engine/__fixtures__/debts';
import { growthDatasets, growthGoldenCases } from '@/engine/__fixtures__/growth';
import { taxEstimateCases2026 } from '@/engine/__fixtures__/tax2026';
import { simulateGrowth } from '@/engine/growth/simulateGrowth';
import { simulateDebt } from '@/engine/loans/simulateDebt';
import { cents } from '@/engine/money';
import { estimateTaxes } from '@/engine/tax/estimateTaxes';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { DebtSimulationInputSchema } from '@/schemas/debt';
import { GrowthSimulationInputSchema } from '@/schemas/growth';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import { HistoricalReturnsSchema } from '@/schemas/returns';
import { TaxInputSchema } from '@/schemas/tax';

import { toDebtInput, toGrowthInput, toTaxInput } from './profileInputs';

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value) as unknown[]) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }
  return value;
}

/** Valid profiles that throw if a function under test tries to change them. */
const frozenProfile = profileArbitrary().map(deepFreeze);

const sum = (amounts: readonly number[]) => amounts.reduce((total, amount) => total + amount, 0);

describe('toTaxInput', () => {
  it('golden G2: derives the PreTaxDeductions from the Accounts (AC-10)', () => {
    const golden = taxEstimateCases2026.find(({ id }) => id === 'G2');
    const input = toTaxInput(sampleProfile);
    expect(input).toEqual(TaxInputSchema.parse(golden?.input));
    expect(input.earners).toEqual([
      // 50,000 on the 401(k). 15,000 on the payroll HSA + 5,000 of benefit premiums.
      { grossMonthlyIncome: 800_000, preTaxDeductions: { retirement: 50_000, cafeteria: 20_000 } },
    ]);
    expect(estimateTaxes(input, taxYear2026)).toEqual(golden?.expected);
  });

  it('gives each Earner only their own deductions, and passes on the tax Assumptions', () => {
    const allocation = { stocksBps: 10_000, bondsBps: 0, cashBps: 0 };
    const [you, partner] = [testId(1), testId(2)];
    const account = (n: number, type: string, monthlyContribution: number, earnerId?: string) => ({
      id: testId(10 + n),
      name: type,
      type,
      balance: 0,
      monthlyContribution,
      allocation,
      earnerId,
    });
    const household = FinancialProfileSchema.parse({
      startMonth: '2026-12',
      earners: [
        { id: you, name: 'You', grossMonthlyIncome: 700_000, benefitPremiums: 3_000 },
        { id: partner, name: 'Partner', grossMonthlyIncome: 400_000, benefitPremiums: 0 },
      ],
      otherIncomes: [],
      expenses: [],
      debts: [],
      accounts: [
        account(1, '401k', 10_000, you),
        account(2, '401k', 20_000, you),
        account(3, '401k', 40_000, partner),
        account(4, 'roth-401k', 80_000, partner),
        account(5, 'hsa', 5_000, partner),
        account(6, 'hsa', 7_000), // not through payroll: no PreTaxDeduction
        account(7, 'ira', 9_000),
      ],
      assets: [],
      assumptions: {
        filingStatus: 'married-filing-jointly',
        stateTaxRateBps: 500,
        taxOverrides: { state: 12_345 },
      },
      scenarios: [],
    });
    expect(toTaxInput(household)).toEqual({
      filingStatus: 'married-filing-jointly',
      earners: [
        { grossMonthlyIncome: 700_000, preTaxDeductions: { retirement: 30_000, cafeteria: 3_000 } },
        { grossMonthlyIncome: 400_000, preTaxDeductions: { retirement: 40_000, cafeteria: 5_000 } },
      ],
      stateTaxRateBps: 500,
      overrides: { state: 12_345 },
    });
  });

  it('is always a valid TaxInput with the same totals as the profile (AC-13)', () => {
    fc.assert(
      fc.property(frozenProfile, (profile) => {
        const input = toTaxInput(profile);
        expect(TaxInputSchema.parse(input)).toEqual(input);

        const { earners, accounts } = profile;
        const contributionsOf = (type: string) =>
          sum(
            accounts
              .filter((account) => account.type === type && account.earnerId !== undefined)
              .map(({ monthlyContribution }) => monthlyContribution),
          );
        const deductions = input.earners.map(({ preTaxDeductions }) => preTaxDeductions);
        expect(sum(input.earners.map((e) => e.grossMonthlyIncome))).toBe(
          sum(earners.map((e) => e.grossMonthlyIncome)),
        );
        expect(sum(deductions.map(({ retirement }) => retirement))).toBe(contributionsOf('401k'));
        expect(sum(deductions.map(({ cafeteria }) => cafeteria))).toBe(
          contributionsOf('hsa') + sum(earners.map(({ benefitPremiums }) => benefitPremiums)),
        );
      }),
    );
  });

  it('ignores OtherIncomes, Expenses, Roth contributions and Scenarios (AC-13)', () => {
    fc.assert(
      fc.property(frozenProfile, (profile) => {
        const changed: FinancialProfile = {
          ...profile,
          otherIncomes: [],
          expenses: [],
          accounts: profile.accounts.map((account) =>
            account.type === 'roth-401k' || account.type === 'roth-ira'
              ? { ...account, monthlyContribution: cents(1) }
              : account,
          ),
          scenarios: [],
        };
        expect(toTaxInput(changed)).toEqual(toTaxInput(profile));
      }),
    );
  });
});

describe('toGrowthInput', () => {
  const zeroReturns = HistoricalReturnsSchema.parse(growthDatasets.zeroReturns);

  it('golden G4: passes the Earner’s gross pay to the EmployerMatch (AC-11)', () => {
    const golden = growthGoldenCases.find(({ id }) => id === 'G4');
    const goldenInput = GrowthSimulationInputSchema.parse(golden?.input);
    const earnerId = testId(1);
    const profile = FinancialProfileSchema.parse({
      startMonth: '2026-12',
      earners: [{ id: earnerId, name: 'You', grossMonthlyIncome: 500_000, benefitPremiums: 0 }],
      otherIncomes: [],
      expenses: [],
      debts: [],
      accounts: [{ ...goldenInput.accounts[0]?.account, id: testId(2), name: '401(k)', earnerId }],
      assets: [],
      assumptions: { inflationBps: 0, runs: 100 },
      scenarios: [],
    });

    const input = toGrowthInput(profile, { horizonPeriods: 12, seed: 1 });
    expect(input).toEqual(goldenInput);
    if (!input) {
      throw new Error('Expected a growth input');
    }

    const projection = simulateGrowth(input, zeroReturns);
    const [expectedRows] = golden?.expected.accounts ?? [];
    expect(expectedRows).toHaveLength(2);
    for (const { period, nominal, todaysDollars } of expectedRows ?? []) {
      expect(projection.accounts[0]?.nominal[period]).toEqual(nominal);
      expect(projection.accounts[0]?.todaysDollars[period]).toEqual(todaysDollars);
    }
  });

  it('gives gross pay only to Accounts with an EmployerMatch (AC-11)', () => {
    const input = toGrowthInput(sampleProfile, { horizonPeriods: 1, seed: 1 });
    expect(input?.accounts.map(({ grossMonthlyIncome }) => grossMonthlyIncome)).toEqual([
      800_000,
      undefined,
      undefined,
    ]);
    if (!input) {
      throw new Error('Expected a growth input');
    }
    // 50% of contributions up to 6% of 800,000: 50% of 48,000.
    const [account401k] = simulateGrowth(input, zeroReturns).accounts;
    expect(account401k?.nominal[0]?.cumulativeEmployerMatch).toBe(24_000);
  });

  it('is null when there is no Account to grow (EC-1)', () => {
    const profile = { ...sampleProfile, accounts: [], scenarios: [] };
    expect(toGrowthInput(profile, { horizonPeriods: 12, seed: 1 })).toBeNull();
  });

  it('is a valid input with the Accounts in profile order, whatever the Scenario (AC-13)', () => {
    fc.assert(
      fc.property(
        frozenProfile.filter(({ accounts }) => accounts.length > 0),
        fc.integer({ min: 1, max: 600 }),
        fc.integer({ min: 0, max: 4_294_967_295 }),
        (profile, horizonPeriods, seed) => {
          const input = toGrowthInput(profile, { horizonPeriods, seed });
          // Parsing drops unknown keys, so this also shows that ids, names and links are left out.
          expect(GrowthSimulationInputSchema.parse(input)).toEqual(input);
          expect(input).toMatchObject({ horizonPeriods, seed });
          expect(input?.accounts.map(({ account }) => account.balance)).toEqual(
            profile.accounts.map(({ balance }) => balance),
          );
          expect(input?.assumptions.inflationBps).toBe(profile.assumptions.inflationBps);
          expect(input?.assumptions.contributionGrowthBps).toBe(
            profile.assumptions.contributionGrowthBps,
          );
          expect(toGrowthInput({ ...profile, scenarios: [] }, { horizonPeriods, seed })).toEqual(
            input,
          );
        },
      ),
    );
  });
});

describe('toDebtInput', () => {
  it.each([
    ['G1', 'Home loan', 23_167_704, 360],
    ['G10', 'Credit card', 888_694, 234],
  ])('golden %s: %s (AC-12)', (goldenId, name, totalInterest, periodsToPayoff) => {
    const golden = debtGoldenCases.find(({ id }) => id === goldenId);
    const debt = sampleProfile.debts.find((item) => item.name === name);
    if (!golden || !debt) {
      throw new Error(`Missing golden case ${goldenId} or debt ${name}`);
    }
    const input = toDebtInput(debt, 600);
    expect(input).toEqual(golden.input);

    const schedule = simulateDebt(input);
    expect(schedule).toMatchObject({ totalInterest, periodsToPayoff });
    expect(schedule.totalInterest).toBe(golden.expected.totalInterest);
    expect(schedule.periodsToPayoff).toBe(golden.expected.periodsToPayoff);
  });

  it('is a valid input without ExtraPayments, for every Debt (AC-13)', () => {
    fc.assert(
      fc.property(frozenProfile, fc.integer({ min: 1, max: 600 }), (profile, horizonPeriods) => {
        for (const debt of profile.debts) {
          const input = toDebtInput(debt, horizonPeriods);
          expect(DebtSimulationInputSchema.parse(input)).toEqual(input);
          expect(input).toMatchObject({ extraPayments: [], horizonPeriods });
          expect(input.debt.balance).toBe(debt.balance);
          expect(input.debt).not.toHaveProperty('id');
          expect(input.debt).not.toHaveProperty('name');
        }
      }),
    );
  });
});

describe('toDebtInput with ExtraPayments', () => {
  it('passes them to the debt engine, none by default', () => {
    const [debt] = sampleProfile.debts;
    if (!debt) {
      throw new Error('sampleProfile has a Debt');
    }
    const extra = { kind: 'lump-sum' as const, amount: cents(100), atPeriod: 3 };
    expect(toDebtInput(debt, 12).extraPayments).toEqual([]);
    expect(toDebtInput(debt, 12, [extra]).extraPayments).toEqual([extra]);
  });
});
