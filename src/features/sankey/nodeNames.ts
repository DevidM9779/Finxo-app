import type { ExpenseGroup, FlowNode } from '@/schemas/flowGraph';
import type { FinancialProfile } from '@/schemas/profile';
import type { FilingStatus, TaxComponent } from '@/schemas/tax';

/** The words for the Nodes of a FlowGraph, which holds no copy itself (spec 005). */

const INCOME_NAMES = {
  'gross-pay': 'Gross pay',
  'other-income': 'Other income',
  'employer-match': 'Employer match',
};

const TAX_NAMES: Record<TaxComponent, string> = {
  federal: 'Federal tax',
  socialSecurity: 'Social Security',
  medicare: 'Medicare',
  state: 'State tax',
};

const EXPENSE_NAMES: Record<ExpenseGroup, string> = {
  housing: 'Housing',
  utilities: 'Utilities',
  groceries: 'Groceries',
  dining: 'Dining',
  transportation: 'Transportation',
  healthcare: 'Healthcare',
  insurance: 'Insurance',
  childcare: 'Childcare',
  subscriptions: 'Subscriptions',
  other: 'Other',
  'benefit-premiums': 'Benefit premiums',
};

export const FILING_STATUS_NAMES: Record<FilingStatus, string> = {
  single: 'Single',
  'married-filing-jointly': 'Married filing jointly',
  'married-filing-separately': 'Married filing separately',
  'head-of-household': 'Head of household',
};

/** A Node's full name. Debts and Accounts have the name the user gave them. */
export function nodeName(node: FlowNode, { debts, accounts }: FinancialProfile): string {
  switch (node.kind) {
    case 'income':
      return INCOME_NAMES[node.id];
    case 'pool':
      return 'Take-home pay';
    case 'tax':
      return TAX_NAMES[node.component];
    case 'expense':
      return EXPENSE_NAMES[node.group];
    case 'debt':
      return debts.find(({ id }) => id === node.debtId)?.name ?? 'Debt';
    case 'account':
      return accounts.find(({ id }) => id === node.accountId)?.name ?? 'Account';
    case 'unallocated':
      return 'Unallocated';
    case 'shortfall':
      return 'Shortfall';
  }
}

/** The headings of the list view, in reading order. */
const HEADINGS = [
  'Income',
  'Before tax',
  'Taxes',
  'Take-home pay',
  'Expenses',
  'Debt payments',
  'Savings and investments',
  "What's left",
] as const;
type Heading = (typeof HEADINGS)[number];

function headingOf(node: FlowNode): Heading {
  switch (node.kind) {
    case 'income':
      return 'Income';
    case 'pool':
      return 'Take-home pay';
    case 'tax':
      return 'Taxes';
    case 'expense':
      return node.group === 'benefit-premiums' ? 'Before tax' : 'Expenses';
    case 'debt':
      return 'Debt payments';
    case 'account':
      return node.preTax ? 'Before tax' : 'Savings and investments';
    case 'unallocated':
    case 'shortfall':
      return "What's left";
  }
}

/** The Nodes under their headings, for the list view. Headings without a Node are left out. */
export function groupNodes(nodes: readonly FlowNode[]): { heading: Heading; nodes: FlowNode[] }[] {
  return HEADINGS.map((heading) => ({
    heading,
    nodes: nodes.filter((node) => headingOf(node) === heading),
  })).filter((group) => group.nodes.length > 0);
}

/** A cautious average width of one character of a 12px name. */
const CHARACTER_WIDTH = 6.5;

/** Splits text into the characters a reader sees, so that an emoji is never cut in half. */
const characters = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** Shortens a name with "…" when it is wider than `width` pixels. */
export function fitName(name: string, width: number): string {
  const parts = Array.from(characters.segment(name), ({ segment }) => segment);
  const room = Math.floor(width / CHARACTER_WIDTH);
  if (parts.length <= room) {
    return name;
  }
  const start = parts.slice(0, Math.max(0, room - 1)).join('');
  return `${start.trimEnd()}…`;
}
