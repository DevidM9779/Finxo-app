import { describe, expect, it } from 'vitest';

import { buildFlowGraph } from '@/engine/cashflow/buildFlowGraph';
import { cents } from '@/engine/money';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { fitName, groupNodes, nodeName } from '@/features/sankey/nodeNames';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';
import { ExpenseGroupSchema, type FlowNode } from '@/schemas/flowGraph';
import { TaxComponentSchema } from '@/schemas/tax';

const graph = buildFlowGraph(sampleProfile, taxYear2026);
const amount = cents(0);

describe('nodeName', () => {
  it.each<[FlowNode, string]>([
    [{ kind: 'income', id: 'gross-pay', amount }, 'Gross pay'],
    [{ kind: 'income', id: 'other-income', amount }, 'Other income'],
    [{ kind: 'income', id: 'employer-match', amount }, 'Employer match'],
    [{ kind: 'pool', id: 'take-home-pay', amount }, 'Take-home pay'],
    [{ kind: 'unallocated', id: 'unallocated', amount }, 'Unallocated'],
    [{ kind: 'shortfall', id: 'shortfall', amount }, 'Shortfall'],
  ])('names $0.id "$1"', (node, name) => {
    expect(nodeName(node, sampleProfile)).toBe(name);
  });

  it('names every tax', () => {
    const names = TaxComponentSchema.options.map((component) =>
      nodeName(
        { kind: 'tax', id: `tax:${component}`, component, source: 'estimate', amount },
        sampleProfile,
      ),
    );
    expect(names).toEqual(['Federal tax', 'Social Security', 'Medicare', 'State tax']);
  });

  it('names every expense group', () => {
    const names = ExpenseGroupSchema.options.map((group) =>
      nodeName({ kind: 'expense', id: `expense:${group}`, group, amount }, sampleProfile),
    );
    expect(names).toEqual([
      'Housing',
      'Utilities',
      'Groceries',
      'Dining',
      'Transportation',
      'Healthcare',
      'Insurance',
      'Childcare',
      'Subscriptions',
      'Other',
      'Benefit premiums',
    ]);
  });

  it("uses the user's own names for Debts and Accounts", () => {
    const names = graph.nodes
      .filter(({ kind }) => kind === 'debt' || kind === 'account')
      .map((node) => nodeName(node, sampleProfile));
    expect(names).toEqual(['401(k)', 'HSA', 'Home loan', 'Credit card', 'Roth IRA']);
  });
});

describe('groupNodes', () => {
  it('puts every Node under one heading, in reading order (AC-18)', () => {
    const groups = groupNodes(graph.nodes).map(({ heading, nodes }) => [
      heading,
      nodes.map((node) => nodeName(node, sampleProfile)),
    ]);
    expect(groups).toEqual([
      ['Income', ['Gross pay', 'Other income', 'Employer match']],
      ['Before tax', ['401(k)', 'HSA', 'Benefit premiums']],
      ['Taxes', ['Federal tax', 'Social Security', 'Medicare', 'State tax']],
      ['Take-home pay', ['Take-home pay']],
      ['Expenses', ['Housing', 'Groceries', 'Dining']],
      ['Debt payments', ['Home loan', 'Credit card']],
      ['Savings and investments', ['Roth IRA']],
      ["What's left", ['Unallocated']],
    ]);
  });

  it('leaves out headings without a Node', () => {
    const onlyDebts = graph.nodes.filter(({ kind }) => kind === 'debt');
    expect(groupNodes(onlyDebts).map(({ heading }) => heading)).toEqual(['Debt payments']);
  });

  it("files a Shortfall under what's left", () => {
    const shortfall: FlowNode = { kind: 'shortfall', id: 'shortfall', amount: cents(1) };
    expect(groupNodes([shortfall])).toEqual([{ heading: "What's left", nodes: [shortfall] }]);
  });
});

describe('fitName', () => {
  it.each([
    ['Credit card with a long name', 85, 'Credit card…'],
    ['Credit card with a long name', 108, 'Credit card wit…'],
    ['Social Security', 97.5, 'Social Security'],
    [sampleIds.you, 0, '…'],
    ['🏠🏠🏠🏠', 13, '🏠…'],
    ['👩‍👧👩‍👧👩‍👧', 13, '👩‍👧…'],
  ])('fits "%s" in %dpx as "%s"', (name, width, expected) => {
    expect(fitName(name, width)).toBe(expected);
  });
});
