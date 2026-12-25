import { describe, expect, it } from 'vitest';

import { testId } from '@/schemas/__fixtures__/profile';
import { FlowGraphSchema, FlowNodeSchema, FlowSchema } from '@/schemas/flowGraph';
import { ExpenseCategorySchema } from '@/schemas/profileItems';

const debtId = testId(1);
const accountId = testId(2);

const nodes = [
  { id: 'take-home-pay', kind: 'pool', amount: 623_313 },
  { id: 'gross-pay', kind: 'income', amount: 800_000 },
  {
    id: 'tax:federal',
    kind: 'tax',
    component: 'federal',
    source: 'estimate',
    amount: 87_017,
  },
  { id: 'expense:housing', kind: 'expense', group: 'housing', amount: 50_000 },
  {
    id: `debt:${debtId}`,
    kind: 'debt',
    debtId,
    amount: 15_000,
    interest: 10_000,
    minimumPayment: 15_000,
  },
  {
    id: `account:${accountId}`,
    kind: 'account',
    accountId,
    amount: 74_000,
    contribution: 50_000,
    employerMatch: 24_000,
    preTax: true,
  },
  { id: 'unallocated', kind: 'unallocated', amount: 323_403 },
  { id: 'shortfall', kind: 'shortfall', amount: 0 },
];

describe('FlowNodeSchema', () => {
  it.each(nodes.map((node) => [node.kind, node] as const))(
    'accepts the kind %s with its own fields',
    (_kind, node) => {
      expect(FlowNodeSchema.parse(node)).toEqual(node);
    },
  );

  it('rejects an asset: it has no monthly Flow', () => {
    const asset = { id: 'asset', kind: 'asset', amount: 100 };
    expect(FlowNodeSchema.safeParse(asset).success).toBe(false);
  });

  it.each(nodes.map((node) => [node.kind, node] as const))(
    'accepts a negative amount only for the pool: %s',
    (kind, node) => {
      expect(FlowNodeSchema.safeParse({ ...node, amount: -1 }).success).toBe(kind === 'pool');
    },
  );

  it('has no minimumPayment for an amortized Debt', () => {
    const loan = { id: `debt:${debtId}`, kind: 'debt', debtId, amount: 119_910, interest: 100_000 };
    expect(FlowNodeSchema.parse(loan)).toEqual(loan);
  });

  it.each([...ExpenseCategorySchema.options, 'benefit-premiums'])(
    'accepts the expense group %s',
    (group) => {
      const node = { id: `expense:${group}`, kind: 'expense', group, amount: 0 };
      expect(FlowNodeSchema.parse(node)).toEqual(node);
    },
  );

  it('rejects an unknown expense group', () => {
    const node = { id: 'expense:rent', kind: 'expense', group: 'rent', amount: 0 };
    expect(FlowNodeSchema.safeParse(node).success).toBe(false);
  });
});

describe('FlowSchema', () => {
  const flow = { source: 'gross-pay', target: 'take-home-pay', amount: 1 };

  it('accepts an amount of one cent', () => {
    expect(FlowSchema.parse(flow)).toEqual(flow);
  });

  it.each([0, -1, 1.5])('rejects an amount of %d', (amount) => {
    expect(FlowSchema.safeParse({ ...flow, amount }).success).toBe(false);
  });
});

describe('FlowGraphSchema', () => {
  it('holds the tax year, the Nodes and the Flows', () => {
    const graph = {
      taxYear: 2026,
      nodes,
      flows: [{ source: 'gross-pay', target: 'take-home-pay', amount: 583_313 }],
    };
    expect(FlowGraphSchema.parse(graph)).toEqual(graph);
  });
});
