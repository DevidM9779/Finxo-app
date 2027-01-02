import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { rawSampleProfile, sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { AssumptionsSchema, FinancialProfileSchema, LIST_CAPS } from '@/schemas/profile';

/** The smallest valid profile: one Earner and empty lists. Tests override single fields. */
const minimalProfile = {
  startMonth: '2026-12',
  earners: [{ id: testId(1), name: 'You', grossMonthlyIncome: 0, benefitPremiums: 0 }],
  otherIncomes: [],
  expenses: [],
  debts: [],
  accounts: [],
  assets: [],
  assumptions: {},
  scenarios: [],
};

const accepts = (overrides: Record<string, unknown>) =>
  FinancialProfileSchema.safeParse({ ...minimalProfile, ...overrides }).success;

describe('AssumptionsSchema', () => {
  it('has a default for everything except ContributionGrowth (AC-5)', () => {
    const assumptions = AssumptionsSchema.parse({});
    expect(assumptions).toEqual({
      inflationBps: 300,
      runs: 1_000,
      blockYears: 5,
      filingStatus: 'single',
      stateTaxRateBps: 0,
      taxOverrides: {},
      targetAge: 67,
    });
    // Missing means "equal to inflation": the schema must not fill it in.
    expect(assumptions).not.toHaveProperty('contributionGrowthBps');
  });

  it.each([
    ['targetAge', 18, 100],
    ['stateTaxRateBps', 0, 2_000],
    ['inflationBps', 0, 2_000],
    ['runs', 100, 10_000],
  ])('accepts %s from %d to %d and nothing beyond (AC-3)', (field, min, max) => {
    const acceptsValue = (value: number) => AssumptionsSchema.safeParse({ [field]: value }).success;
    expect([min - 1, min, max, max + 1].map(acceptsValue)).toEqual([false, true, true, false]);
    expect(acceptsValue(min + 0.5)).toBe(false);
  });
});

describe('FinancialProfileSchema: structure', () => {
  it('keeps every field of a full profile (AC-2)', () => {
    expect(sampleProfile).toEqual(rawSampleProfile);
    expect(FinancialProfileSchema.parse(sampleProfile)).toEqual(sampleProfile);
  });

  it('accepts one Earner with gross 0 and every other list empty (EC-1)', () => {
    const profile = FinancialProfileSchema.parse(minimalProfile);
    expect(profile.earners).toHaveLength(1);
    expect(profile.assumptions.targetAge).toBe(67);
    expect(profile).not.toHaveProperty('birthYear'); // no honest default (AC-5)
  });

  it.each(Object.keys(minimalProfile))('needs %s', (field) => {
    expect(accepts({ [field]: undefined })).toBe(false);
  });

  it('takes a birthYear from 1900 to 2100 (AC-3)', () => {
    const { birthYear } = FinancialProfileSchema.shape;
    const acceptsYear = (year: unknown) => birthYear.safeParse(year).success;
    expect([1899, 1900, 2100, 2101].map(acceptsYear)).toEqual([false, true, true, false]);
    expect([1986.5, '1986'].map(acceptsYear)).toEqual([false, false]);
  });

  it('drops unknown keys', () => {
    const parsed = FinancialProfileSchema.parse({ ...minimalProfile, extra: true });
    expect(parsed).not.toHaveProperty('extra');
  });
});

describe('FinancialProfileSchema: list caps (AC-4)', () => {
  const allocation = { stocksBps: 0, bondsBps: 0, cashBps: 10_000 };
  /** `count` copies of an item, each with its own id. */
  const many = (count: number, item: object) =>
    Array.from({ length: count }, (_, i) => ({ id: testId(100 + i), name: 'Item', ...item }));

  it.each([
    ['otherIncomes', 20, { monthlyAmount: 1 }],
    ['expenses', 100, { category: 'other', monthlyAmount: 1 }],
    ['debts', 20, { form: 'revolving', balance: 1, aprBps: 0, paymentPlan: { kind: 'minimum' } }],
    ['accounts', 20, { type: 'savings', balance: 1, monthlyContribution: 1, allocation }],
    ['assets', 20, { marketValue: 1 }],
    ['scenarios', 1, { changes: [] }],
  ])('%s: 0 to %d items', (list, cap, item) => {
    const acceptsCount = (count: number) => accepts({ [list]: many(count, item) });
    expect([0, cap, cap + 1].map(acceptsCount)).toEqual([true, true, false]);
  });

  it('earners: 1 or 2', () => {
    const acceptsCount = (count: number) =>
      accepts({
        earners: many(count, { grossMonthlyIncome: 1, benefitPremiums: 0 }),
        assumptions: { filingStatus: 'married-filing-jointly' },
      });
    expect([0, 1, 2, 3].map(acceptsCount)).toEqual([false, true, true, false]);
  });

  it('exports the caps, so that the UI does not repeat them (spec 006, EC-1)', () => {
    expect(LIST_CAPS).toEqual({
      earners: 2,
      otherIncomes: 20,
      expenses: 100,
      debts: 20,
      accounts: 20,
      assets: 20,
      scenarios: 1,
    });
  });

  it.each([
    ['earners', 'At most 2 earners are allowed.'],
    ['otherIncomes', 'At most 20 other incomes are allowed.'],
    ['expenses', 'At most 100 expenses are allowed.'],
    ['debts', 'At most 20 debts are allowed.'],
    ['accounts', 'At most 20 accounts are allowed.'],
    ['assets', 'At most 20 assets are allowed.'],
    ['scenarios', 'At most 1 scenario is allowed.'],
  ] as const)('%s: one item over the cap says "%s" (spec 006, EC-1)', (list, message) => {
    const messages = (count: number) =>
      FinancialProfileSchema.shape[list]
        .safeParse(many(count, {}))
        .error?.issues.map((issue) => issue.message) ?? [];
    expect(messages(LIST_CAPS[list])).not.toContain(message);
    expect(messages(LIST_CAPS[list] + 1)).toContain(message);
  });
});

/** The paths of the issues for a profile, or `[]` when it is valid. */
const issuePaths = (profile: unknown) =>
  FinancialProfileSchema.safeParse(profile).error?.issues.map((issue) => issue.path) ?? [];

const MISSING_ID = testId(999);

describe('FinancialProfileSchema: ids and links (AC-6)', () => {
  const [changePayment, changeExpense, changeContribution] =
    rawSampleProfile.scenarios[0]?.changes ?? [];
  const withChange = (change: object) => ({
    ...rawSampleProfile,
    scenarios: [{ id: sampleIds.scenario, name: 'Test', changes: [change] }],
  });

  it('rejects an id used twice in one list', () => {
    const [first, second] = rawSampleProfile.expenses;
    const expenses = [first, { ...second, id: first?.id }];
    expect(issuePaths({ ...rawSampleProfile, expenses, scenarios: [] })).toEqual([
      ['expenses', 1, 'id'],
    ]);
  });

  it('rejects an id used in two lists', () => {
    const otherIncomes = [{ id: sampleIds.you, name: 'Rental income', monthlyAmount: 1 }];
    expect(issuePaths({ ...rawSampleProfile, otherIncomes })).toEqual([['otherIncomes', 0, 'id']]);
  });

  it('rejects an id shared by a Change and another item', () => {
    expect(issuePaths(withChange({ ...changeExpense, id: sampleIds.car }))).toEqual([
      ['scenarios', 0, 'changes', 0, 'id'],
    ]);
  });

  it('rejects an Account funded by an Earner who does not exist', () => {
    const [account401k, ...others] = rawSampleProfile.accounts;
    const accounts = [{ ...account401k, earnerId: MISSING_ID }, ...others];
    expect(issuePaths({ ...rawSampleProfile, accounts })).toEqual([['accounts', 0, 'earnerId']]);
  });

  it('rejects an Asset linked to a Debt that does not exist', () => {
    const assets = [{ id: sampleIds.home, name: 'Home', marketValue: 1, debtId: MISSING_ID }];
    expect(issuePaths({ ...rawSampleProfile, assets })).toEqual([['assets', 0, 'debtId']]);
  });

  it('rejects two Assets linked to the same Debt (EC-9)', () => {
    const [home, car] = rawSampleProfile.assets;
    const assets = [home, { ...car, debtId: sampleIds.homeLoan }];
    expect(issuePaths({ ...rawSampleProfile, assets })).toEqual([['assets', 1, 'debtId']]);
  });

  it.each([
    ['debtId', { ...changePayment, debtId: MISSING_ID }],
    ['expenseId', { ...changeExpense, expenseId: MISSING_ID }],
    ['accountId', { ...changeContribution, accountId: MISSING_ID }],
    // The id exists, but it belongs to another kind of item.
    ['debtId', { ...changePayment, debtId: sampleIds.groceries }],
  ])('rejects a Change whose %s points to nothing', (field, change) => {
    expect(issuePaths(withChange(change))).toEqual([['scenarios', 0, 'changes', 0, field]]);
  });
});

describe('FinancialProfileSchema: PreTaxDeductions (AC-8)', () => {
  const allocation = { stocksBps: 10_000, bondsBps: 0, cashBps: 0 };
  const you = { id: testId(1), name: 'You', grossMonthlyIncome: 100_000, benefitPremiums: 10_000 };
  const partner = { ...you, id: testId(2), name: 'Partner' };
  const account = (n: number, type: string, monthlyContribution: number, earnerId?: string) => ({
    id: testId(10 + n),
    name: type,
    type,
    balance: 0,
    monthlyContribution,
    allocation,
    earnerId,
  });
  const household = (accounts: unknown[], earners: unknown[] = [you]) => ({
    ...minimalProfile,
    earners,
    accounts,
    assumptions: { filingStatus: earners.length === 2 ? 'married-filing-jointly' : 'single' },
  });

  it('accepts deductions equal to gross and rejects one Cent more (EC-3)', () => {
    // 60,000 (401k) + 30,000 (payroll HSA) + 10,000 (premiums) = 100,000.
    const hsa = account(2, 'hsa', 30_000, you.id);
    expect(issuePaths(household([account(1, '401k', 60_000, you.id), hsa]))).toEqual([]);
    expect(issuePaths(household([account(1, '401k', 60_001, you.id), hsa]))).toEqual([
      ['earners', 0],
    ]);
  });

  it('checks each Earner separately', () => {
    const accounts = [account(1, '401k', 90_000, you.id), account(2, '401k', 90_001, partner.id)];
    expect(issuePaths(household(accounts, [you, partner]))).toEqual([['earners', 1]]);
  });

  it('ignores contributions made after tax (EC-4)', () => {
    const afterTax = [
      account(1, 'roth-401k', 100_001, you.id),
      account(2, 'hsa', 100_001),
      account(3, 'ira', 100_001),
    ];
    expect(issuePaths(household(afterTax))).toEqual([]);
  });

  it('accepts a Change that raises a contribution above gross (EC-11)', () => {
    const change = {
      id: testId(20),
      kind: 'contribution-amount',
      accountId: testId(11),
      fromPeriod: 0,
      monthlyContribution: 100_001,
    };
    expect(
      issuePaths({
        ...household([account(1, '401k', 0, you.id)]),
        scenarios: [{ id: testId(21), name: 'Test', changes: [change] }],
      }),
    ).toEqual([]);
  });

  it('gives a result for the largest amounts, never an exception (EC-2)', () => {
    const max = Number.MAX_SAFE_INTEGER;
    const rich = { ...you, grossMonthlyIncome: max, benefitPremiums: 0 };
    const accounts = [account(1, '401k', max, you.id), account(2, 'hsa', max, you.id)];
    expect(issuePaths(household(accounts, [rich]))).toEqual([['earners', 0]]);
    expect(issuePaths(household(accounts.slice(0, 1), [rich]))).toEqual([]);
  });
});

describe('FinancialProfileSchema: people', () => {
  const [you] = minimalProfile.earners;
  const partner = { ...you, id: testId(2), name: 'Partner' };

  it.each([
    ['married-filing-jointly', true],
    ['single', false],
    ['married-filing-separately', false],
    ['head-of-household', false],
  ])('two Earners with %s: %s (EC-5)', (filingStatus, valid) => {
    const profile = {
      ...minimalProfile,
      earners: [you, partner],
      assumptions: { filingStatus },
    };
    expect(issuePaths(profile)).toEqual(valid ? [] : [['earners']]);
  });

  it('accepts one Earner with married-filing-jointly', () => {
    expect(accepts({ assumptions: { filingStatus: 'married-filing-jointly' } })).toBe(true);
  });

  it('rejects a birthYear after the Start month (EC-6)', () => {
    expect(accepts({ birthYear: 2026 })).toBe(true);
    expect(issuePaths({ ...minimalProfile, birthYear: 2027 })).toEqual([['birthYear']]);
  });

  it('accepts a targetAge that has already passed (EC-6)', () => {
    expect(accepts({ birthYear: 1950, assumptions: { targetAge: 60 } })).toBe(true);
  });
});

describe('FinancialProfileSchema: property', () => {
  it('every generated profile parses to itself (AC-2, AC-6)', () => {
    fc.assert(
      fc.property(profileArbitrary(), (profile) => {
        expect(FinancialProfileSchema.parse(profile)).toEqual(profile);
      }),
    );
  });
});

describe('spareCashAccountId (spec 007, AC-26, AC-28)', () => {
  const withChoice = (spareCashAccountId: string) => ({
    ...rawSampleProfile,
    assumptions: { ...rawSampleProfile.assumptions, spareCashAccountId },
  });

  it('stays missing in a profile without it, which parses unchanged (AC-28)', () => {
    const parsed = FinancialProfileSchema.parse(rawSampleProfile);
    expect(parsed).toEqual(rawSampleProfile);
    expect(parsed.assumptions).not.toHaveProperty('spareCashAccountId');
  });

  it.each([sampleIds.account401k, sampleIds.hsa, sampleIds.rothIra])(
    'accepts an existing Account of any type (%s)',
    (id) => {
      expect(FinancialProfileSchema.parse(withChoice(id)).assumptions.spareCashAccountId).toBe(id);
    },
  );

  it('refuses an Account that does not exist (EC-11)', () => {
    const result = FinancialProfileSchema.safeParse(withChoice(testId(99)));
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        message: 'Spare cash goes to an account that does not exist.',
        path: ['assumptions', 'spareCashAccountId'],
      }),
    ]);
  });
});

describe('the gross pay rule and Scenarios (spec 008, AC-10)', () => {
  it('accepts a profile whose Scenario breaks it', () => {
    const over = {
      ...rawSampleProfile,
      scenarios: [
        {
          id: sampleIds.scenario,
          name: 'My scenario',
          changes: [
            {
              id: sampleIds.contributionChange,
              kind: 'contribution-amount',
              accountId: sampleIds.account401k,
              fromPeriod: 0,
              monthlyContribution: 100_000_000,
            },
          ],
        },
      ],
    };
    expect(FinancialProfileSchema.safeParse(over).success).toBe(true);
  });
});
