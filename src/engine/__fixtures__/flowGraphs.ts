import { rawSampleProfile, sampleIds, testId } from '@/schemas/__fixtures__/profile';

/**
 * Golden FlowGraphs F1–F9 (spec 005, ADR 0021).
 *
 * If a test against this file fails, assume the code is wrong.
 * Changing an expected value needs explicit approval (CLAUDE.md, protected path).
 *
 * Source: an independent Python 3 script with exact fractions (`fractions.Fraction`) and no project
 * code. Its tax, debt and EmployerMatch functions follow the published rules cited in
 * `tax2026.ts` (IRS Rev. Proc. 2025-32, SSA wage base, IRC §3101), `debts.ts` and spec 003. It also
 * reproduces the approved golden values of tax G1, G2, G3, G12 and G13, of debt G1, G10, G11 and
 * G12, and the 24,000 EmployerMatch of `sampleProfile` (spec 004, AC-11).
 *
 * How the script derives the Flows (verbatim, with `tx` = the four monthly taxes):
 *
 *   take = gross - sum(r + c for _, r, c in earners) - sum(tx.values())
 *   pool = take + other
 *   out = sum(expenses.values()) + sum(debts.values()) + sum(after.values())
 *   net = pool - out
 *   left = gross
 *   for k, v in pretax.items(): add('gross-pay', k, v); left -= v
 *   add('gross-pay', 'benefit-premiums', premiums); left -= premiums
 *   over = []
 *   for k, v in tx.items():
 *       g = min(v, left); add('gross-pay', 'tax:' + k, g); left -= g; over.append((k, v - g))
 *   add('gross-pay', 'take-home-pay', left); add('other-income', 'take-home-pay', other)
 *   add('shortfall', 'take-home-pay', max(0, -net))
 *   for k, v in matches.items(): add('employer-match', k, v)
 *   for k, v in over: add('take-home-pay', 'tax:' + k, v)
 *   for d in (expenses, debts, after):
 *       for k, v in d.items(): add('take-home-pay', k, v)
 *   add('take-home-pay', 'unallocated', max(0, net))
 *
 * `add` skips amounts of 0. The script then checks that every Node which both receives and sends
 * money sends out exactly what it receives.
 *
 * Units: amounts are Cents per month, rates are bps. `profile` is raw (unparsed) and must go through
 * `FinancialProfileSchema` in tests. Nodes and Flows are in the order `buildFlowGraph` returns them.
 */

const income = (id: 'gross-pay' | 'other-income' | 'employer-match', amount: number) => ({
  kind: 'income',
  id,
  amount,
});
const takeHomePay = (amount: number) => ({ kind: 'pool', id: 'take-home-pay', amount });
const unallocated = (amount: number) => ({ kind: 'unallocated', id: 'unallocated', amount });
const shortfall = (amount: number) => ({ kind: 'shortfall', id: 'shortfall', amount });
const expense = (group: string, amount: number) => ({
  kind: 'expense',
  id: `expense:${group}`,
  group,
  amount,
});
const tax = (component: string, amount: number, source = 'estimate') => ({
  kind: 'tax',
  id: `tax:${component}`,
  component,
  source,
  amount,
});
const account = (
  accountId: string,
  contribution: number,
  employerMatch: number,
  preTax: boolean,
) => ({
  kind: 'account',
  id: `account:${accountId}`,
  accountId,
  amount: contribution + employerMatch,
  contribution,
  employerMatch,
  preTax,
});
const flow = (source: string, target: string, amount: number) => ({ source, target, amount });

const ids = {
  you: testId(1),
  partner: testId(2),
  housing: testId(3),
  card: testId(4),
  account: testId(5),
  otherIncome: testId(6),
};

/** The smallest valid profile: one Earner and nothing else. */
const profile = (grossMonthlyIncome: number) => ({
  startMonth: '2026-12',
  earners: [{ id: ids.you, name: 'You', grossMonthlyIncome, benefitPremiums: 0 }],
  otherIncomes: [],
  expenses: [],
  debts: [],
  accounts: [],
  assets: [],
  assumptions: {},
  scenarios: [],
});
const housing = (monthlyAmount: number) => [
  { id: ids.housing, name: 'Housing', category: 'housing', monthlyAmount },
];
const allStocks = { stocksBps: 10_000, bondsBps: 0, cashBps: 0 };

export const flowGraphGoldenCases = [
  {
    id: 'F1',
    description: 'sampleProfile (AC-1)',
    profile: rawSampleProfile,
    expected: {
      taxYear: 2026,
      nodes: [
        takeHomePay(623_313), // 583,313 + 40,000 of OtherIncome
        income('gross-pay', 800_000),
        income('other-income', 40_000),
        income('employer-match', 24_000), // 50% of 6% of 800,000
        account(sampleIds.account401k, 50_000, 24_000, true),
        account(sampleIds.hsa, 15_000, 0, true),
        expense('benefit-premiums', 5_000),
        tax('federal', 87_017),
        tax('socialSecurity', 48_360),
        tax('medicare', 11_310),
        tax('state', 0),
        expense('housing', 50_000),
        expense('groceries', 60_000),
        expense('dining', 45_000),
        {
          kind: 'debt',
          id: `debt:${sampleIds.homeLoan}`,
          debtId: sampleIds.homeLoan,
          amount: 119_910,
          interest: 100_000,
        },
        {
          kind: 'debt',
          id: `debt:${sampleIds.creditCard}`,
          debtId: sampleIds.creditCard,
          amount: 15_000,
          interest: 10_000,
          minimumPayment: 15_000,
        },
        account(sampleIds.rothIra, 10_000, 0, false),
        unallocated(323_403),
      ],
      flows: [
        flow('gross-pay', 'take-home-pay', 583_313),
        flow('gross-pay', `account:${sampleIds.account401k}`, 50_000),
        flow('gross-pay', `account:${sampleIds.hsa}`, 15_000),
        flow('gross-pay', 'expense:benefit-premiums', 5_000),
        flow('gross-pay', 'tax:federal', 87_017),
        flow('gross-pay', 'tax:socialSecurity', 48_360),
        flow('gross-pay', 'tax:medicare', 11_310),
        flow('other-income', 'take-home-pay', 40_000),
        flow('employer-match', `account:${sampleIds.account401k}`, 24_000),
        flow('take-home-pay', 'expense:housing', 50_000),
        flow('take-home-pay', 'expense:groceries', 60_000),
        flow('take-home-pay', 'expense:dining', 45_000),
        flow('take-home-pay', `debt:${sampleIds.homeLoan}`, 119_910),
        flow('take-home-pay', `debt:${sampleIds.creditCard}`, 15_000),
        flow('take-home-pay', `account:${sampleIds.rothIra}`, 10_000),
        flow('take-home-pay', 'unallocated', 323_403),
      ],
    },
  },
  {
    id: 'F2',
    description: 'housing above Take-home pay: Shortfall (AC-2)',
    profile: {
      ...profile(500_000),
      expenses: housing(450_000),
      assumptions: { stateTaxRateBps: 500 },
    },
    expected: {
      taxYear: 2026,
      nodes: [
        takeHomePay(394_917), // tax G1
        income('gross-pay', 500_000),
        shortfall(55_083),
        expense('benefit-premiums', 0),
        tax('federal', 41_833),
        tax('socialSecurity', 31_000),
        tax('medicare', 7_250),
        tax('state', 25_000),
        expense('housing', 450_000),
        unallocated(0),
      ],
      flows: [
        flow('gross-pay', 'take-home-pay', 394_917),
        flow('gross-pay', 'tax:federal', 41_833),
        flow('gross-pay', 'tax:socialSecurity', 31_000),
        flow('gross-pay', 'tax:medicare', 7_250),
        flow('gross-pay', 'tax:state', 25_000),
        flow('shortfall', 'take-home-pay', 55_083),
        flow('take-home-pay', 'expense:housing', 450_000),
      ],
    },
  },
  {
    id: 'F3',
    description: 'two Earners, and a card paying a fixed $300 (AC-3)',
    profile: {
      ...profile(1_600_000),
      earners: [
        { id: ids.you, name: 'You', grossMonthlyIncome: 1_600_000, benefitPremiums: 0 },
        { id: ids.partner, name: 'Partner', grossMonthlyIncome: 600_000, benefitPremiums: 0 },
      ],
      expenses: housing(300_000),
      debts: [
        {
          id: ids.card,
          name: 'Card',
          form: 'revolving',
          balance: 500_000,
          aprBps: 2_400,
          paymentPlan: { kind: 'fixed', monthlyPayment: 30_000 },
        },
      ],
      assumptions: { filingStatus: 'married-filing-jointly', stateTaxRateBps: 400 },
    },
    expected: {
      taxYear: 2026,
      nodes: [
        takeHomePay(1_606_292), // tax G3
        income('gross-pay', 2_200_000),
        expense('benefit-premiums', 0),
        tax('federal', 340_233),
        tax('socialSecurity', 132_525),
        tax('medicare', 32_950),
        tax('state', 88_000),
        expense('housing', 300_000),
        {
          kind: 'debt',
          id: `debt:${ids.card}`,
          debtId: ids.card,
          amount: 30_000, // debt G11
          interest: 10_000,
          minimumPayment: 15_000,
        },
        unallocated(1_276_292),
      ],
      flows: [
        flow('gross-pay', 'take-home-pay', 1_606_292),
        flow('gross-pay', 'tax:federal', 340_233),
        flow('gross-pay', 'tax:socialSecurity', 132_525),
        flow('gross-pay', 'tax:medicare', 32_950),
        flow('gross-pay', 'tax:state', 88_000),
        flow('take-home-pay', 'expense:housing', 300_000),
        flow('take-home-pay', `debt:${ids.card}`, 30_000),
        flow('take-home-pay', 'unallocated', 1_276_292),
      ],
    },
  },
  {
    id: 'F4',
    description: 'a federal TaxOverride above gross pay (AC-4)',
    profile: { ...profile(100_000), assumptions: { taxOverrides: { federal: 200_000 } } },
    expected: {
      taxYear: 2026,
      nodes: [
        takeHomePay(-107_650), // tax G12
        income('gross-pay', 100_000),
        shortfall(107_650),
        expense('benefit-premiums', 0),
        tax('federal', 200_000, 'override'),
        tax('socialSecurity', 6_200),
        tax('medicare', 1_450),
        tax('state', 0),
        unallocated(0),
      ],
      flows: [
        flow('gross-pay', 'tax:federal', 100_000),
        flow('shortfall', 'take-home-pay', 107_650),
        flow('take-home-pay', 'tax:federal', 100_000),
        flow('take-home-pay', 'tax:socialSecurity', 6_200),
        flow('take-home-pay', 'tax:medicare', 1_450),
      ],
    },
  },
  {
    id: 'F5',
    description: 'F4 with an OtherIncome that covers the taxes (AC-4)',
    profile: {
      ...profile(100_000),
      otherIncomes: [{ id: ids.otherIncome, name: 'Side income', monthlyAmount: 150_000 }],
      assumptions: { taxOverrides: { federal: 200_000 } },
    },
    expected: {
      taxYear: 2026,
      nodes: [
        takeHomePay(42_350), // −107,650 + 150,000
        income('gross-pay', 100_000),
        income('other-income', 150_000),
        expense('benefit-premiums', 0),
        tax('federal', 200_000, 'override'),
        tax('socialSecurity', 6_200),
        tax('medicare', 1_450),
        tax('state', 0),
        unallocated(42_350),
      ],
      flows: [
        flow('gross-pay', 'tax:federal', 100_000),
        flow('other-income', 'take-home-pay', 150_000),
        flow('take-home-pay', 'tax:federal', 100_000),
        flow('take-home-pay', 'tax:socialSecurity', 6_200),
        flow('take-home-pay', 'tax:medicare', 1_450),
        flow('take-home-pay', 'unallocated', 42_350),
      ],
    },
  },
  {
    id: 'F6',
    description: 'all gross pay contributed to a 401(k) (AC-4)',
    profile: {
      ...profile(100_000),
      expenses: housing(20_000),
      accounts: [
        {
          id: ids.account,
          name: '401(k)',
          type: '401k',
          balance: 0,
          monthlyContribution: 100_000,
          allocation: allStocks,
          earnerId: ids.you,
        },
      ],
    },
    expected: {
      taxYear: 2026,
      nodes: [
        takeHomePay(-7_650), // tax G13
        income('gross-pay', 100_000),
        shortfall(27_650),
        account(ids.account, 100_000, 0, true),
        expense('benefit-premiums', 0),
        tax('federal', 0),
        tax('socialSecurity', 6_200),
        tax('medicare', 1_450),
        tax('state', 0),
        expense('housing', 20_000),
        unallocated(0),
      ],
      flows: [
        flow('gross-pay', `account:${ids.account}`, 100_000),
        flow('shortfall', 'take-home-pay', 27_650),
        flow('take-home-pay', 'tax:socialSecurity', 6_200),
        flow('take-home-pay', 'tax:medicare', 1_450),
        flow('take-home-pay', 'expense:housing', 20_000),
      ],
    },
  },
  {
    id: 'F7',
    description: 'a roth-401k with an EmployerMatch (AC-5)',
    profile: {
      ...profile(500_000),
      accounts: [
        {
          id: ids.account,
          name: 'Roth 401(k)',
          type: 'roth-401k',
          balance: 0,
          monthlyContribution: 30_000,
          allocation: allStocks,
          // 100% of the first 3% of pay, then 50% of the next 2%.
          employerMatch: {
            tiers: [
              { matchRateBps: 10_000, payShareBps: 300 },
              { matchRateBps: 5_000, payShareBps: 200 },
            ],
          },
          earnerId: ids.you,
        },
      ],
      assumptions: { stateTaxRateBps: 500 },
    },
    expected: {
      taxYear: 2026,
      nodes: [
        takeHomePay(394_917),
        income('gross-pay', 500_000),
        income('employer-match', 20_000), // 15,000 + 50% of 10,000
        expense('benefit-premiums', 0),
        tax('federal', 41_833),
        tax('socialSecurity', 31_000),
        tax('medicare', 7_250),
        tax('state', 25_000),
        account(ids.account, 30_000, 20_000, false),
        unallocated(364_917),
      ],
      flows: [
        flow('gross-pay', 'take-home-pay', 394_917),
        flow('gross-pay', 'tax:federal', 41_833),
        flow('gross-pay', 'tax:socialSecurity', 31_000),
        flow('gross-pay', 'tax:medicare', 7_250),
        flow('gross-pay', 'tax:state', 25_000),
        flow('employer-match', `account:${ids.account}`, 20_000),
        flow('take-home-pay', `account:${ids.account}`, 30_000),
        flow('take-home-pay', 'unallocated', 364_917),
      ],
    },
  },
  {
    id: 'F8',
    description: 'no pay and nothing else: no Flows (EC-1)',
    profile: profile(0),
    expected: {
      taxYear: 2026,
      nodes: [
        takeHomePay(0),
        income('gross-pay', 0),
        expense('benefit-premiums', 0),
        tax('federal', 0),
        tax('socialSecurity', 0),
        tax('medicare', 0),
        tax('state', 0),
        unallocated(0),
      ],
      flows: [],
    },
  },
  {
    id: 'F9',
    description: 'F2 with housing equal to Take-home pay (EC-3)',
    profile: {
      ...profile(500_000),
      expenses: housing(394_917),
      assumptions: { stateTaxRateBps: 500 },
    },
    expected: {
      taxYear: 2026,
      nodes: [
        takeHomePay(394_917),
        income('gross-pay', 500_000),
        expense('benefit-premiums', 0),
        tax('federal', 41_833),
        tax('socialSecurity', 31_000),
        tax('medicare', 7_250),
        tax('state', 25_000),
        expense('housing', 394_917),
        unallocated(0),
      ],
      flows: [
        flow('gross-pay', 'take-home-pay', 394_917),
        flow('gross-pay', 'tax:federal', 41_833),
        flow('gross-pay', 'tax:socialSecurity', 31_000),
        flow('gross-pay', 'tax:medicare', 7_250),
        flow('gross-pay', 'tax:state', 25_000),
        flow('take-home-pay', 'expense:housing', 394_917),
      ],
    },
  },
];
