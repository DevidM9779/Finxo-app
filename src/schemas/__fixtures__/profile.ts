import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

/**
 * Test data for the FinancialProfile (spec 004, plan.md "Tests"). Its Debts are golden cases G1 and
 * G10 of `engine/__fixtures__/debts.ts`, and its taxes are G2 of `engine/__fixtures__/tax2026.ts`.
 */

/** The n-th test id: a valid UUID. */
export const testId = (n: number): string =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** The ids used in `sampleProfile`. */
export const sampleIds = {
  you: testId(1),
  rentalIncome: testId(2),
  housing: testId(3),
  groceries: testId(4),
  diningOut: testId(5),
  homeLoan: testId(6),
  creditCard: testId(7),
  account401k: testId(8),
  hsa: testId(9),
  rothIra: testId(10),
  home: testId(11),
  car: testId(12),
  scenario: testId(13),
  extraPaymentChange: testId(14),
  expenseChange: testId(15),
  contributionChange: testId(16),
};

/** `sampleProfile` before parsing: every field is written out, including the defaults. */
export const rawSampleProfile = {
  startMonth: '2026-12',
  birthYear: 1986,
  earners: [
    { id: sampleIds.you, name: 'You', grossMonthlyIncome: 800_000, benefitPremiums: 5_000 },
  ],
  otherIncomes: [{ id: sampleIds.rentalIncome, name: 'Rental income', monthlyAmount: 40_000 }],
  expenses: [
    {
      id: sampleIds.housing,
      name: 'Property tax and insurance',
      category: 'housing',
      monthlyAmount: 50_000,
    },
    { id: sampleIds.groceries, name: 'Groceries', category: 'groceries', monthlyAmount: 60_000 },
    { id: sampleIds.diningOut, name: 'Dining out', category: 'dining', monthlyAmount: 45_000 },
  ],
  debts: [
    {
      id: sampleIds.homeLoan,
      name: 'Home loan',
      form: 'amortized',
      loanType: 'mortgage',
      balance: 20_000_000,
      aprBps: 600,
      paymentTerms: { kind: 'term', remainingTermMonths: 360 },
    },
    {
      id: sampleIds.creditCard,
      name: 'Credit card',
      form: 'revolving',
      balance: 500_000,
      aprBps: 2_400,
      paymentPlan: { kind: 'minimum' },
    },
  ],
  accounts: [
    {
      id: sampleIds.account401k,
      name: '401(k)',
      type: '401k',
      balance: 2_500_000,
      monthlyContribution: 50_000,
      allocation: { stocksBps: 8_000, bondsBps: 2_000, cashBps: 0 },
      employerMatch: { tiers: [{ matchRateBps: 5_000, payShareBps: 600 }] },
      earnerId: sampleIds.you,
    },
    {
      id: sampleIds.hsa,
      name: 'HSA',
      type: 'hsa',
      balance: 300_000,
      monthlyContribution: 15_000,
      allocation: { stocksBps: 0, bondsBps: 0, cashBps: 10_000 },
      earnerId: sampleIds.you,
    },
    {
      id: sampleIds.rothIra,
      name: 'Roth IRA',
      type: 'roth-ira',
      balance: 500_000,
      monthlyContribution: 10_000,
      allocation: { stocksBps: 6_000, bondsBps: 3_000, cashBps: 1_000 },
    },
  ],
  assets: [
    { id: sampleIds.home, name: 'Home', marketValue: 32_500_000, debtId: sampleIds.homeLoan },
    { id: sampleIds.car, name: 'Car', marketValue: 1_800_000 },
  ],
  assumptions: {
    inflationBps: 300,
    runs: 1_000,
    blockYears: 5,
    filingStatus: 'single',
    stateTaxRateBps: 0,
    taxOverrides: {},
    targetAge: 67,
  },
  scenarios: [
    {
      id: sampleIds.scenario,
      name: 'Debt-free sooner',
      changes: [
        {
          id: sampleIds.extraPaymentChange,
          kind: 'extra-payment',
          debtId: sampleIds.homeLoan,
          extraPayment: { kind: 'recurring', amount: 20_000, fromPeriod: 0 },
        },
        {
          id: sampleIds.expenseChange,
          kind: 'expense-amount',
          expenseId: sampleIds.diningOut,
          fromPeriod: 1,
          monthlyAmount: 30_000,
        },
        {
          id: sampleIds.contributionChange,
          kind: 'contribution-amount',
          accountId: sampleIds.account401k,
          fromPeriod: 12,
          monthlyContribution: 65_000,
        },
      ],
    },
  ],
};

/** One valid FinancialProfile that uses every kind of item. */
export const sampleProfile: FinancialProfile = FinancialProfileSchema.parse(rawSampleProfile);
