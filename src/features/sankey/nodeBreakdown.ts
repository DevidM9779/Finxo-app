import { addCents, cents, subtractCents, type Cents } from '@/engine/money';
import { bpsToPercentString } from '@/lib/percent';
import type { FlowGraph, FlowNode } from '@/schemas/flowGraph';
import type { FinancialProfile } from '@/schemas/profile';

/** One line that explains an amount. The sign shows how it counts toward the Node's amount. */
export type BreakdownRow =
  { label: string; amount: Cents; sign?: '+' | '−' } | { label: string; text: string };

export interface BreakdownSection {
  heading?: string;
  rows: BreakdownRow[];
}

type NodeOf<Kind extends FlowNode['kind']> = Extract<FlowNode, { kind: Kind }>;

const sumOf = (amounts: readonly Cents[]): Cents => amounts.reduce(addCents, cents(0));

/** The totals behind Take-home pay and what is left of it, all taken from the FlowGraph. */
function monthTotals({ nodes }: FlowGraph) {
  const amountOf = (id: string) => nodes.find((node) => node.id === id)?.amount ?? cents(0);
  const sumOfKind = (kind: FlowNode['kind']) =>
    sumOf(nodes.filter((node) => node.kind === kind).map(({ amount }) => amount));
  const contributions = (preTax: boolean) =>
    sumOf(
      nodes.flatMap((node) =>
        node.kind === 'account' && node.preTax === preTax ? [node.contribution] : [],
      ),
    );
  // Benefit premiums are an `expense` Node, but they leave gross pay before tax.
  const benefitPremiums = amountOf('expense:benefit-premiums');
  return {
    grossPay: amountOf('gross-pay'),
    preTaxDeductions: addCents(contributions(true), benefitPremiums),
    taxes: sumOfKind('tax'),
    otherIncome: amountOf('other-income'),
    takeHomePay: amountOf('take-home-pay'),
    expenses: subtractCents(sumOfKind('expense'), benefitPremiums),
    debtPayments: sumOfKind('debt'),
    savings: contributions(false),
    unallocated: amountOf('unallocated'),
    shortfall: amountOf('shortfall'),
  };
}

function takeHomePaySections(graph: FlowGraph): BreakdownSection[] {
  const totals = monthTotals(graph);
  return [
    {
      rows: [
        { label: 'Gross pay', amount: totals.grossPay },
        { label: 'Pre-tax deductions', amount: totals.preTaxDeductions, sign: '−' },
        { label: 'Estimated taxes', amount: totals.taxes, sign: '−' },
        { label: 'Other income', amount: totals.otherIncome, sign: '+' },
      ],
    },
    {
      heading: 'Where it goes',
      rows: [
        { label: 'Expenses', amount: totals.expenses },
        { label: 'Debt payments', amount: totals.debtPayments },
        { label: 'Savings and investments', amount: totals.savings },
        totals.shortfall > 0
          ? { label: 'Shortfall', amount: totals.shortfall }
          : { label: 'Unallocated', amount: totals.unallocated },
      ],
    },
  ];
}

function whatIsLeftRows(graph: FlowGraph): BreakdownRow[] {
  const totals = monthTotals(graph);
  return [
    { label: 'Take-home pay', amount: totals.takeHomePay },
    { label: 'Expenses', amount: totals.expenses, sign: '−' },
    { label: 'Debt payments', amount: totals.debtPayments, sign: '−' },
    { label: 'Savings and investments', amount: totals.savings, sign: '−' },
    // Take-home pay depends on the tax estimate, and the sheet covers the screen's estimate line.
    { label: 'Based on', text: 'Estimated taxes' },
  ];
}

function incomeRows(
  id: NodeOf<'income'>['id'],
  { nodes }: FlowGraph,
  { earners, otherIncomes, accounts }: FinancialProfile,
): BreakdownRow[] {
  switch (id) {
    case 'gross-pay':
      return earners.map((earner) => ({ label: earner.name, amount: earner.grossMonthlyIncome }));
    case 'other-income':
      return otherIncomes.map(({ name, monthlyAmount }) => ({
        label: name,
        amount: monthlyAmount,
      }));
    case 'employer-match':
      return accounts
        .filter((account) => account.employerMatch !== undefined)
        .flatMap(({ id: accountId, name }) =>
          nodes.flatMap((node) =>
            node.kind === 'account' && node.accountId === accountId
              ? [{ label: name, amount: node.employerMatch }]
              : [],
          ),
        );
  }
}

function debtRows(node: NodeOf<'debt'>, { debts }: FinancialProfile): BreakdownRow[] {
  const debt = debts.find(({ id }) => id === node.debtId);
  if (!debt) {
    return [];
  }
  const rows: BreakdownRow[] = [
    { label: 'Payment', amount: node.amount },
    { label: 'Interest', amount: node.interest },
    { label: 'Principal', amount: subtractCents(node.amount, node.interest) },
    { label: 'Balance', amount: debt.balance },
    { label: 'APR', text: `${bpsToPercentString(debt.aprBps)}%` },
  ];
  if (node.minimumPayment !== undefined) {
    rows.push({ label: 'Minimum payment', amount: node.minimumPayment });
  }
  if (debt.form === 'amortized' && debt.paymentTerms.kind === 'term') {
    const months = debt.paymentTerms.remainingTermMonths;
    rows.push({
      label: 'Remaining term',
      text: `${String(months)} ${months === 1 ? 'month' : 'months'}`,
    });
  }
  return rows;
}

function accountRows(node: NodeOf<'account'>, { accounts }: FinancialProfile): BreakdownRow[] {
  const account = accounts.find(({ id }) => id === node.accountId);
  if (!account) {
    return [];
  }
  const match: BreakdownRow[] = account.employerMatch
    ? [{ label: 'Employer match', amount: node.employerMatch }]
    : [];
  return [
    { label: 'Your contribution', amount: node.contribution },
    ...match,
    { label: 'Balance', amount: account.balance },
  ];
}

/** How a Node's amount is made up, as listed in spec 005. */
export function nodeBreakdown(
  node: FlowNode,
  graph: FlowGraph,
  profile: FinancialProfile,
): BreakdownSection[] {
  switch (node.kind) {
    case 'income':
      return [{ rows: incomeRows(node.id, graph, profile) }];
    case 'pool':
      return takeHomePaySections(graph);
    case 'tax':
      return [
        {
          rows: [
            { label: 'Each month', amount: node.amount },
            {
              label: 'Based on',
              text: node.source === 'override' ? 'Your own amount' : 'Estimate',
            },
            { label: 'Tax year', text: String(graph.taxYear) },
          ],
        },
      ];
    case 'expense': {
      const rows =
        node.group === 'benefit-premiums'
          ? profile.earners.map(({ name, benefitPremiums }) => ({
              label: name,
              amount: benefitPremiums,
            }))
          : profile.expenses
              .filter(({ category }) => category === node.group)
              .map(({ name, monthlyAmount }) => ({ label: name, amount: monthlyAmount }));
      return [{ rows }];
    }
    case 'debt':
      return [{ rows: debtRows(node, profile) }];
    case 'account':
      return [{ rows: accountRows(node, profile) }];
    case 'unallocated':
    case 'shortfall':
      return [{ rows: whatIsLeftRows(graph) }];
  }
}
