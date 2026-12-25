import { employerMatch } from '@/engine/growth/employerMatch';
import { addCents, cents, subtractCents, type Cents } from '@/engine/money';
import { toTaxInput } from '@/engine/profileInputs';
import { estimateTaxes } from '@/engine/tax/estimateTaxes';
import type { ExpenseGroup, Flow, FlowGraph, FlowNode } from '@/schemas/flowGraph';
import type { FinancialProfile } from '@/schemas/profile';
import { ExpenseCategorySchema, preTaxKind, type ProfileAccount } from '@/schemas/profileItems';
import { TaxComponentSchema, type TaxEstimate, type TaxYearTable } from '@/schemas/tax';

import { firstDebtPayment } from './firstDebtPayment';

type NodeOf<Kind extends FlowNode['kind']> = Extract<FlowNode, { kind: Kind }>;

const sumOf = (amounts: readonly Cents[]): Cents => amounts.reduce(addCents, cents(0));
const amountsOf = (nodes: readonly { amount: Cents }[]) => nodes.map(({ amount }) => amount);
const smaller = (a: Cents, b: Cents): Cents => (a < b ? a : b);
const zeroOrMore = (amount: Cents): Cents => (amount > 0 ? amount : cents(0));

/** An Account's contribution, and its EmployerMatch on the pay of the Earner who funds it. */
function accountNode(
  account: ProfileAccount,
  earners: FinancialProfile['earners'],
): NodeOf<'account'> {
  const { id, monthlyContribution: contribution, employerMatch: rule, earnerId } = account;
  const pay = earners.find((earner) => earner.id === earnerId)?.grossMonthlyIncome ?? cents(0);
  const match = rule ? employerMatch(contribution, pay, rule.tiers) : cents(0);
  return {
    kind: 'account',
    id: `account:${id}`,
    accountId: id,
    amount: addCents(contribution, match),
    contribution,
    employerMatch: match,
    preTax: preTaxKind(account) !== null,
  };
}

function expenseNode(group: ExpenseGroup, amounts: readonly Cents[]): NodeOf<'expense'> {
  return { kind: 'expense', id: `expense:${group}`, group, amount: sumOf(amounts) };
}

/** One Node per ExpenseCategory that has an Expense, in the order of the categories. */
function expenseNodes(expenses: FinancialProfile['expenses']): NodeOf<'expense'>[] {
  return ExpenseCategorySchema.options.flatMap((category) => {
    const inCategory = expenses.filter((expense) => expense.category === category);
    return inCategory.length > 0
      ? [
          expenseNode(
            category,
            inCategory.map(({ monthlyAmount }) => monthlyAmount),
          ),
        ]
      : [];
  });
}

function taxNodes({ components }: TaxEstimate): NodeOf<'tax'>[] {
  return TaxComponentSchema.options.map((component) => ({
    kind: 'tax',
    id: `tax:${component}`,
    component,
    ...components[component],
  }));
}

/**
 * The FlowGraph of Period 0 (spec 005, ADR 0021): every Node and Flow of the month, without a
 * Scenario's Changes. Pure; `profile` must already be parsed by `FinancialProfileSchema`.
 *
 * Every amount comes rounded from the tax, debt and EmployerMatch engines, and is only added or
 * subtracted here. Throws a `RangeError` if an amount leaves the safe-integer range.
 */
export function buildFlowGraph(profile: FinancialProfile, table: TaxYearTable): FlowGraph {
  const { earners, otherIncomes, expenses, debts, accounts } = profile;
  const estimate = estimateTaxes(toTaxInput(profile), table);

  const grossPay = sumOf(earners.map(({ grossMonthlyIncome }) => grossMonthlyIncome));
  const otherIncome = sumOf(otherIncomes.map(({ monthlyAmount }) => monthlyAmount));
  const takeHomePay = addCents(estimate.takeHomePay, otherIncome);

  const accountNodes = accounts.map((account) => accountNode(account, earners));
  const preTaxAccounts = accountNodes.filter(({ preTax }) => preTax);
  const benefitPremiums = expenseNode(
    'benefit-premiums',
    earners.map((earner) => earner.benefitPremiums),
  );
  const taxes = taxNodes(estimate);
  const afterTaxAccounts = accountNodes.filter(({ preTax }) => !preTax);
  const categories = expenseNodes(expenses);
  const debtNodes = debts.map((debt): NodeOf<'debt'> => {
    const { payment, ...parts } = firstDebtPayment(debt);
    return { kind: 'debt', id: `debt:${debt.id}`, debtId: debt.id, amount: payment, ...parts };
  });

  const outflows = sumOf([
    ...amountsOf(categories),
    ...amountsOf(debtNodes),
    ...afterTaxAccounts.map(({ contribution }) => contribution),
  ]);
  // At most one of the two is more than 0, so Take-home pay always sends out what it receives.
  const unallocated = zeroOrMore(subtractCents(takeHomePay, outflows));
  const shortfall = zeroOrMore(subtractCents(outflows, takeHomePay));

  const nodes: FlowNode[] = [
    { kind: 'pool', id: 'take-home-pay', amount: takeHomePay },
    { kind: 'income', id: 'gross-pay', amount: grossPay },
  ];
  if (otherIncomes.length > 0) {
    nodes.push({ kind: 'income', id: 'other-income', amount: otherIncome });
  }
  if (accounts.some((account) => account.employerMatch !== undefined)) {
    const amount = sumOf(accountNodes.map((node) => node.employerMatch));
    nodes.push({ kind: 'income', id: 'employer-match', amount });
  }
  if (shortfall > 0) {
    nodes.push({ kind: 'shortfall', id: 'shortfall', amount: shortfall });
  }
  nodes.push(
    ...preTaxAccounts,
    benefitPremiums,
    ...taxes,
    ...categories,
    ...debtNodes,
    ...afterTaxAccounts,
    { kind: 'unallocated', id: 'unallocated', amount: unallocated },
  );

  const flows: Flow[] = [];
  const send = (source: string, target: string, amount: Cents) => {
    if (amount > 0) {
      flows.push({ source, target, amount });
    }
  };

  // Gross pay covers the PreTaxDeductions first, then the taxes as far as it goes. Take-home pay
  // covers the rest of the taxes (AC-4).
  let payLeft = subtractCents(
    subtractCents(grossPay, sumOf(preTaxAccounts.map(({ contribution }) => contribution))),
    benefitPremiums.amount,
  );
  const taxesFromPay = taxes.map(({ id, amount }) => {
    const covered = smaller(amount, payLeft);
    payLeft = subtractCents(payLeft, covered);
    return { id, covered, uncovered: subtractCents(amount, covered) };
  });

  send('gross-pay', 'take-home-pay', payLeft);
  for (const { id, contribution } of preTaxAccounts) {
    send('gross-pay', id, contribution);
  }
  send('gross-pay', benefitPremiums.id, benefitPremiums.amount);
  for (const { id, covered } of taxesFromPay) {
    send('gross-pay', id, covered);
  }
  send('other-income', 'take-home-pay', otherIncome);
  for (const { id, employerMatch: match } of accountNodes) {
    send('employer-match', id, match);
  }
  send('shortfall', 'take-home-pay', shortfall);
  for (const { id, uncovered } of taxesFromPay) {
    send('take-home-pay', id, uncovered);
  }
  for (const { id, amount } of [...categories, ...debtNodes]) {
    send('take-home-pay', id, amount);
  }
  for (const { id, contribution } of afterTaxAccounts) {
    send('take-home-pay', id, contribution);
  }
  send('take-home-pay', 'unallocated', unallocated);

  return { taxYear: estimate.taxYear, nodes, flows };
}
