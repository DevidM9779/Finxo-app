import { sampleIds } from '@/schemas/__fixtures__/profile';

/**
 * Golden values for editing a FinancialProfile (spec 006, ADR 0022): M1–M5 move the Start month,
 * E1–E4 are Equity, and H1–H3 take a payment out of a housing Expense.
 *
 * If a test against this file fails, assume the code is wrong.
 * Changing an expected value needs explicit approval (CLAUDE.md, protected path).
 *
 * Sources:
 * - M and H: the independent Python 3 script below, with exact fractions and no project code. It uses
 *   the annuity formula and rounding rules cited in `debts.ts`. Its payment (119,910, published as
 *   $1,199.10) and first two balances for debt G1 match the approved golden case G1.
 * - E: the CFPB's definition of equity, "the amount your property is currently worth, minus the
 *   amount of any existing mortgage on your property"
 *   (https://www.consumerfinance.gov/consumer-tools/mortgages/answers/key-terms/).
 *
 * Units: amounts are Cents, rates are bps, `periods` and `fromPeriod` count months. Debts and Changes
 * are raw (unparsed) and must go through their schemas in tests.
 *
 * Reference script (verbatim):
 *
 *   from fractions import Fraction as F
 *   import math
 *
 *   def rnd(x):  # half away from zero (ADR 0015), for x >= 0
 *       fl = math.floor(x)
 *       return fl + 1 if x - fl >= F(1, 2) else fl
 *
 *   def annuity(b, apr, n):
 *       if apr == 0:
 *           return rnd(F(b, n))
 *       r = F(apr, 120000); g = (1 + r) ** n
 *       return rnd(b * r * g / (g - 1))
 *
 *   def balances(b, apr, kind, value, months):
 *       """The balance at the end of each of the next `months` Periods (at most 600)."""
 *       pay = annuity(b, apr, value) if kind == "term" else value
 *       ends = []
 *       for p in range(min(months, 600)):
 *           if b == 0: break
 *           owed = b + rnd(F(b * apr, 120000))
 *           due = owed if kind == "term" and p == value - 1 else min(pay, owed)
 *           b = owed - due
 *           ends.append(b)
 *       return ends
 *
 *   def move(b, apr, kind, value, months):
 *       ends = balances(b, apr, kind, value, months)
 *       left = ends[-1] if ends else b
 *       return left, (max(1, value - months) if kind == "term" else value)
 *
 *   # H: max(0, amount - payment)      E: market value - balance
 */

const homeLoan = {
  form: 'amortized',
  loanType: 'mortgage',
  balance: 20_000_000,
  aprBps: 600,
  paymentTerms: { kind: 'term', remainingTermMonths: 360 },
};

const paymentLoan = {
  form: 'amortized',
  loanType: 'auto',
  balance: 2_500_000,
  aprBps: 700,
  paymentTerms: { kind: 'payment', monthlyPayment: 60_000 },
};

const shortLoan = {
  form: 'amortized',
  loanType: 'student',
  balance: 1_000_000,
  aprBps: 600,
  paymentTerms: { kind: 'term', remainingTermMonths: 3 },
};

/** One loan, `periods` months later. The home loan of M1 and M2 is debt G1. */
export const moveDebtGoldenCases = [
  {
    id: 'M1',
    description: 'home loan after 3 payments',
    debt: homeLoan,
    periods: 3,
    expected: {
      balance: 19_939_970,
      paymentTerms: { kind: 'term', remainingTermMonths: 357 },
    },
  },
  {
    id: 'M2',
    description: 'home loan after 12 payments',
    debt: homeLoan,
    periods: 12,
    expected: {
      balance: 19_754_399,
      paymentTerms: { kind: 'term', remainingTermMonths: 348 },
    },
  },
  {
    id: 'M3',
    description: 'loan with a stored payment, after 3 payments',
    debt: paymentLoan,
    periods: 3,
    expected: {
      balance: 2_362_953,
      paymentTerms: { kind: 'payment', monthlyPayment: 60_000 },
    },
  },
  {
    id: 'M3',
    description: 'loan with a stored payment, long after its payoff',
    debt: paymentLoan,
    periods: 60,
    expected: { balance: 0, paymentTerms: { kind: 'payment', monthlyPayment: 60_000 } },
  },
  {
    id: 'M4',
    description: 'loan at 0% APR',
    debt: {
      form: 'amortized',
      loanType: 'auto',
      balance: 1_000_000,
      aprBps: 0,
      paymentTerms: { kind: 'term', remainingTermMonths: 7 },
    },
    periods: 3,
    expected: { balance: 571_429, paymentTerms: { kind: 'term', remainingTermMonths: 4 } },
  },
  {
    id: 'M5',
    description: 'loan whose last month has just passed',
    debt: shortLoan,
    periods: 3,
    expected: { balance: 0, paymentTerms: { kind: 'term', remainingTermMonths: 1 } },
  },
  {
    id: 'M5',
    description: 'loan whose last month passed two months ago',
    debt: shortLoan,
    periods: 5,
    expected: { balance: 0, paymentTerms: { kind: 'term', remainingTermMonths: 1 } },
  },
];

/** M1: the end balances of Periods 0, 1 and 2 of the loan in M3. */
export const paymentLoanEndBalances = [2_454_583, 2_408_901, 2_362_953];

/** What the home loan of M1 and M2 costs a month, before and after the move. */
export const homeLoanPayment = 119_910;

/**
 * `sampleProfile` with a later Start month: M1 and M2 as whole profiles. Only the Start month, the
 * home loan and the Periods of the three Changes differ from `sampleProfile`.
 */
export const moveStartMonthGoldenCases = [
  {
    id: 'M1',
    from: '2026-12',
    to: '2027-03',
    periods: 3,
    homeLoan: { balance: 19_939_970, remainingTermMonths: 357 },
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
        fromPeriod: 0,
        monthlyAmount: 30_000,
      },
      {
        id: sampleIds.contributionChange,
        kind: 'contribution-amount',
        accountId: sampleIds.account401k,
        fromPeriod: 9,
        monthlyContribution: 65_000,
      },
    ],
  },
  {
    id: 'M2',
    from: '2026-12',
    to: '2027-12',
    periods: 12,
    homeLoan: { balance: 19_754_399, remainingTermMonths: 348 },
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
        fromPeriod: 0,
        monthlyAmount: 30_000,
      },
      {
        id: sampleIds.contributionChange,
        kind: 'contribution-amount',
        accountId: sampleIds.account401k,
        fromPeriod: 0,
        monthlyContribution: 65_000,
      },
    ],
  },
];

/** `linkedBalance` is the balance of the linked Debt, or `null` without a link. */
export const equityGoldenCases = [
  { id: 'E1', marketValue: 32_500_000, linkedBalance: 20_000_000, equity: 12_500_000 },
  { id: 'E2', marketValue: 1_800_000, linkedBalance: 2_500_000, equity: -700_000 },
  { id: 'E3', marketValue: 1_800_000, linkedBalance: null, equity: 1_800_000 },
  { id: 'E4', marketValue: 1_800_000, linkedBalance: 0, equity: 1_800_000 },
];

/** H1 is the housing Expense of `starterProfile`. The payment is that of debt G1. */
export const expenseWithoutPaymentGoldenCases = [
  { id: 'H1', amount: 150_050, payment: 119_910, left: 30_140 },
  { id: 'H2', amount: 119_910, payment: 119_910, left: 0 },
  { id: 'H3', amount: 100_000, payment: 119_910, left: 0 },
];
