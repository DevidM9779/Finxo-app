import fc from 'fast-check';

import { cents, type Cents } from '@/engine/money';
import { testId } from '@/schemas/__fixtures__/profile';
import type { Account } from '@/schemas/account';
import type { Debt, ExtraPayment } from '@/schemas/debt';
import type { FinancialProfile } from '@/schemas/profile';
import { ExpenseCategorySchema } from '@/schemas/profileItems';
import type { Change } from '@/schemas/scenario';
import { FilingStatusSchema } from '@/schemas/tax';

/**
 * A fast-check generator of valid FinancialProfiles (spec 004, plan.md "Tests").
 * Only tests import it, so fast-check never reaches the app bundle.
 */

/** Up to $10M. */
const arbitraryAmount = fc.integer({ min: 0, max: 1_000_000_000 }).map(cents);
const arbitraryPositiveAmount = fc.integer({ min: 1, max: 1_000_000_000 }).map(cents);

/** Any text that is already trimmed, at most 60 characters long. */
const arbitraryName = fc.string({ unit: 'binary', maxLength: 29 }).map((text) => `N${text}`.trim());

const arbitraryAllocation = fc
  .tuple(fc.integer({ min: 0, max: 10_000 }), fc.integer({ min: 0, max: 10_000 }))
  .map(([a, b]) => ({
    stocksBps: Math.min(a, b),
    bondsBps: Math.abs(a - b),
    cashBps: 10_000 - Math.max(a, b),
  }));

const arbitraryAprBps = fc.integer({ min: 0, max: 9_999 });

const arbitraryDebt: fc.Arbitrary<Debt> = fc.oneof(
  fc.record({
    form: fc.constant('revolving' as const),
    balance: arbitraryAmount,
    aprBps: arbitraryAprBps,
    paymentPlan: fc.oneof(
      fc.record({ kind: fc.constant('minimum' as const) }),
      fc.record({ kind: fc.constant('fixed' as const), monthlyPayment: arbitraryPositiveAmount }),
    ),
  }),
  fc.record({
    form: fc.constant('amortized' as const),
    loanType: fc.constantFrom('mortgage' as const, 'auto' as const, 'student' as const),
    balance: arbitraryAmount,
    aprBps: arbitraryAprBps,
    paymentTerms: fc.record({
      kind: fc.constant('term' as const),
      remainingTermMonths: fc.integer({ min: 1, max: 600 }),
    }),
  }),
  fc
    .record({ balance: arbitraryAmount, aprBps: arbitraryAprBps, principal: arbitraryAmount })
    .map(({ balance, aprBps, principal }) => ({
      form: 'amortized' as const,
      loanType: 'student' as const,
      balance,
      aprBps,
      // Always more than the first Period's interest, which an amortized Debt must cover.
      paymentTerms: {
        kind: 'payment' as const,
        monthlyPayment: cents(Math.floor((balance * aprBps) / 120_000) + 2 + principal),
      },
    })),
);

const arbitraryAccount = fc.record({
  type: fc.constantFrom<Account['type']>(
    '401k',
    'roth-401k',
    'ira',
    'roth-ira',
    'hsa',
    'brokerage',
    'savings',
  ),
  name: arbitraryName,
  balance: arbitraryAmount,
  monthlyContribution: arbitraryAmount,
  allocation: arbitraryAllocation,
  tiers: fc.array(
    fc.record({
      matchRateBps: fc.integer({ min: 1, max: 20_000 }),
      payShareBps: fc.integer({ min: 1, max: 3_333 }),
    }),
    { maxLength: 3 },
  ),
  earnerIndex: fc.nat({ max: 1 }),
  payrollHsa: fc.boolean(),
});

const arbitraryExtraPayment: fc.Arbitrary<ExtraPayment> = fc.oneof(
  fc.record({
    kind: fc.constant('lump-sum' as const),
    amount: arbitraryPositiveAmount,
    atPeriod: fc.integer({ min: 0, max: 599 }),
  }),
  fc
    .record({
      amount: arbitraryPositiveAmount,
      fromPeriod: fc.integer({ min: 0, max: 299 }),
      duration: fc.option(fc.integer({ min: 0, max: 300 }), { nil: undefined }),
    })
    .map(({ amount, fromPeriod, duration }) => ({
      kind: 'recurring' as const,
      amount,
      fromPeriod,
      ...(duration !== undefined && { untilPeriod: fromPeriod + duration }),
    })),
);

/** A Change before it has a target. `targetIndex` picks one of the existing items of its kind. */
const arbitraryChange = fc.record({
  kind: fc.constantFrom<Change['kind']>('extra-payment', 'expense-amount', 'contribution-amount'),
  targetIndex: fc.nat({ max: 100 }),
  amount: arbitraryAmount,
  extraPayment: arbitraryExtraPayment,
});

const arbitraryRate = fc.integer({ min: 0, max: 2_000 });

const arbitraryAssumptions = (maxRuns: number) =>
  fc.record(
    {
      inflationBps: arbitraryRate,
      contributionGrowthBps: arbitraryRate,
      runs: fc.integer({ min: 100, max: maxRuns }),
      blockYears: fc.integer({ min: 1, max: 20 }),
      filingStatus: fc.constantFrom(...FilingStatusSchema.options),
      stateTaxRateBps: arbitraryRate,
      taxOverrides: fc.record(
        {
          federal: arbitraryAmount,
          socialSecurity: arbitraryAmount,
          medicare: arbitraryAmount,
          state: arbitraryAmount,
        },
        { requiredKeys: [] },
      ),
      targetAge: fc.integer({ min: 18, max: 100 }),
    },
    {
      requiredKeys: [
        'inflationBps',
        'runs',
        'blockYears',
        'filingStatus',
        'stateTaxRateBps',
        'taxOverrides',
        'targetAge',
      ],
    },
  );

const sum = (amounts: readonly number[]): number =>
  amounts.reduce((total, amount) => total + amount, 0);

/** Generates valid FinancialProfiles with every kind of item and link. */
export function profileArbitrary({ maxRuns = 10_000 } = {}): fc.Arbitrary<FinancialProfile> {
  return fc
    .record({
      startYear: fc.integer({ min: 2000, max: 2099 }),
      startMonth: fc.integer({ min: 1, max: 12 }),
      age: fc.option(fc.integer({ min: 0, max: 100 }), { nil: undefined }),
      earners: fc.array(
        // `payLeft` is what gross pay leaves after PreTaxDeductions, so the profile is valid.
        fc.record({
          name: arbitraryName,
          benefitPremiums: arbitraryAmount,
          payLeft: arbitraryAmount,
        }),
        { minLength: 1, maxLength: 2 },
      ),
      otherIncomes: fc.array(fc.record({ name: arbitraryName, monthlyAmount: arbitraryAmount }), {
        maxLength: 3,
      }),
      expenses: fc.array(
        fc.record({
          name: arbitraryName,
          category: fc.constantFrom(...ExpenseCategorySchema.options),
          monthlyAmount: arbitraryAmount,
        }),
        { maxLength: 5 },
      ),
      debts: fc.array(fc.record({ name: arbitraryName, debt: arbitraryDebt }), { maxLength: 4 }),
      accounts: fc.array(arbitraryAccount, { maxLength: 5 }),
      assets: fc.array(
        fc.record({ name: arbitraryName, marketValue: arbitraryAmount, linked: fc.boolean() }),
        { maxLength: 4 },
      ),
      assumptions: arbitraryAssumptions(maxRuns),
      spareCashIndex: fc.option(fc.nat({ max: 100 }), { nil: undefined }),
      scenario: fc.option(
        fc.record({ name: arbitraryName, changes: fc.array(arbitraryChange, { maxLength: 8 }) }),
        { nil: undefined },
      ),
    })
    .map((parts): FinancialProfile => {
      let lastId = 0;
      const nextId = () => {
        lastId += 1;
        return testId(lastId);
      };

      const earnerIds = parts.earners.map(nextId);
      const otherIncomes = parts.otherIncomes.map((income) => ({ id: nextId(), ...income }));
      const expenses = parts.expenses.map((expense) => ({ id: nextId(), ...expense }));
      const debts = parts.debts.map(({ name, debt }) => ({ ...debt, id: nextId(), name }));

      const accounts = parts.accounts.map(({ tiers, earnerIndex, payrollHsa, ...account }) => {
        const is401k = account.type === '401k' || account.type === 'roth-401k';
        const fromPaycheck = is401k || (account.type === 'hsa' && payrollHsa);
        return {
          id: nextId(),
          ...account,
          ...(is401k && tiers.length > 0 && { employerMatch: { tiers } }),
          ...(fromPaycheck && { earnerId: earnerIds[earnerIndex % earnerIds.length] }),
        };
      });

      const earners = parts.earners.map(({ name, benefitPremiums, payLeft }, index) => {
        const id = earnerIds[index] ?? '';
        const preTax = accounts.filter(
          ({ type, earnerId }) => earnerId === id && (type === '401k' || type === 'hsa'),
        );
        const contributions = sum(preTax.map(({ monthlyContribution }) => monthlyContribution));
        const grossMonthlyIncome: Cents = cents(contributions + benefitPremiums + payLeft);
        return { id, name, grossMonthlyIncome, benefitPremiums };
      });

      // Asset i can only be linked to Debt i, so no Debt is linked twice.
      const assets = parts.assets.map(({ linked, ...asset }, index) => {
        const debt = debts[index];
        return { id: nextId(), ...asset, ...(linked && debt && { debtId: debt.id }) };
      });

      const scenarios = (parts.scenario ? [parts.scenario] : []).map(({ name, changes }) => ({
        id: nextId(),
        name,
        changes: changes.flatMap(({ kind, targetIndex, amount, extraPayment }, index): Change[] => {
          const id = nextId();
          // One Period per Change, so two never set the same amount from the same Period.
          const fromPeriod = index * 70;
          switch (kind) {
            case 'extra-payment': {
              const target = debts[targetIndex % debts.length];
              return target ? [{ id, kind, debtId: target.id, extraPayment }] : [];
            }
            case 'expense-amount': {
              const target = expenses[targetIndex % expenses.length];
              return target
                ? [{ id, kind, expenseId: target.id, fromPeriod, monthlyAmount: amount }]
                : [];
            }
            case 'contribution-amount': {
              const target = accounts[targetIndex % accounts.length];
              return target
                ? [{ id, kind, accountId: target.id, fromPeriod, monthlyContribution: amount }]
                : [];
            }
          }
        }),
      }));

      const spareCashAccount =
        parts.spareCashIndex === undefined
          ? undefined
          : accounts[parts.spareCashIndex % accounts.length];

      return {
        startMonth: `${String(parts.startYear)}-${String(parts.startMonth).padStart(2, '0')}`,
        ...(parts.age !== undefined && { birthYear: parts.startYear - parts.age }),
        earners,
        otherIncomes,
        expenses,
        debts,
        accounts,
        assets,
        assumptions: {
          ...parts.assumptions,
          ...(spareCashAccount && { spareCashAccountId: spareCashAccount.id }),
          // Only this FilingStatus can have two Earners.
          ...(earners.length === 2 && { filingStatus: 'married-filing-jointly' as const }),
        },
        scenarios,
      };
    });
}
