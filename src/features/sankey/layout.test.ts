import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { flowGraphGoldenCases } from '@/engine/__fixtures__/flowGraphs';
import { buildFlowGraph } from '@/engine/cashflow/buildFlowGraph';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { flowRibbon, layoutFlowGraph, type SankeyLayout } from '@/features/sankey/layout';
import { rawSampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import type { FlowGraph } from '@/schemas/flowGraph';
import { FinancialProfileSchema } from '@/schemas/profile';
import { ExpenseCategorySchema } from '@/schemas/profileItems';

const build = (rawProfile: unknown): FlowGraph =>
  buildFlowGraph(FinancialProfileSchema.parse(rawProfile), taxYear2026);

const golden = (id: string): FlowGraph =>
  build(flowGraphGoldenCases.find((candidate) => candidate.id === id)?.profile);

/** The Nodes of each column, left to right and top to bottom. */
function columnsOf({ nodes }: SankeyLayout) {
  const xs = [...new Set(nodes.map(({ x }) => x))].sort((a, b) => a - b);
  return xs.map((x) => nodes.filter((node) => node.x === x).sort((a, b) => a.y - b.y));
}

/** Layout is floating-point pixels: a millionth of a pixel off is still in place. */
const EPSILON = 1e-6;

function expectUsableLayout(graph: FlowGraph, width: number) {
  const layout = layoutFlowGraph(graph, width);
  const columns = columnsOf(layout);
  expect(columns.length).toBeLessThanOrEqual(3);
  expect(layout.height).toBe(240 + 44 * Math.max(...columns.map((column) => column.length)));

  const order = graph.nodes.map(({ id }) => id);
  for (const column of columns) {
    const ranks = column.map(({ node }) => order.indexOf(node.id));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    column.forEach(({ touchArea }, index) => {
      expect(touchArea.height).toBeGreaterThanOrEqual(44 - EPSILON);
      expect(touchArea.x).toBeGreaterThanOrEqual(0);
      expect(touchArea.x + touchArea.width).toBeLessThanOrEqual(width + EPSILON);
      expect(touchArea.y).toBeGreaterThanOrEqual(-EPSILON);
      expect(touchArea.y + touchArea.height).toBeLessThanOrEqual(layout.height + EPSILON);
      const above = column[index - 1]?.touchArea;
      if (above) {
        expect(above.y + above.height).toBeLessThanOrEqual(touchArea.y + EPSILON);
      }
    });
  }
}

describe('layoutFlowGraph', () => {
  it('lays out F1 in 3 columns, 548px tall (AC-11)', () => {
    const layout = layoutFlowGraph(golden('F1'), 343);
    expect(layout.height).toBe(548);
    expect(columnsOf(layout).map((column) => column.map(({ node }) => node.id))).toEqual([
      ['gross-pay', 'other-income', 'employer-match'],
      [
        'take-home-pay',
        expect.stringMatching(/^account:/),
        expect.stringMatching(/^account:/),
        'expense:benefit-premiums',
        'tax:federal',
        'tax:socialSecurity',
        'tax:medicare',
      ],
      [
        'expense:housing',
        'expense:groceries',
        'expense:dining',
        expect.stringMatching(/^debt:/),
        expect.stringMatching(/^debt:/),
        expect.stringMatching(/^account:/),
        'unallocated',
      ],
    ]);
  });

  it('fits a profile at its caps in 51 rows and 2,484px (EC-11)', () => {
    const graph = build({
      ...rawSampleProfile,
      earners: [{ ...rawSampleProfile.earners[0], grossMonthlyIncome: 5_000_000 }],
      otherIncomes: [],
      expenses: ExpenseCategorySchema.options.map((category, index) => ({
        id: testId(100 + index),
        name: category,
        category,
        monthlyAmount: 1_000,
      })),
      debts: Array.from({ length: 20 }, (_, index) => ({
        id: testId(200 + index),
        name: `Card ${String(index)}`,
        form: 'revolving',
        balance: 10_000,
        aprBps: 2_000,
        paymentPlan: { kind: 'minimum' },
      })),
      accounts: Array.from({ length: 20 }, (_, index) => ({
        id: testId(300 + index),
        name: `IRA ${String(index)}`,
        type: 'ira',
        balance: 0,
        monthlyContribution: 1_000,
        allocation: { stocksBps: 10_000, bondsBps: 0, cashBps: 0 },
      })),
      assets: [],
      scenarios: [],
    });
    const layout = layoutFlowGraph(graph, 343);
    expect(columnsOf(layout).at(-1)).toHaveLength(51);
    expect(layout.height).toBe(2_484);
    expectUsableLayout(graph, 343);
  });

  it('keeps a tiny Flow at least 1px thick and its Node tappable (EC-12)', () => {
    const graph = build({
      ...rawSampleProfile,
      earners: [{ ...rawSampleProfile.earners[0], grossMonthlyIncome: 10_000_000 }],
      expenses: [{ id: testId(3), name: 'Gum', category: 'other', monthlyAmount: 1 }],
      scenarios: [],
    });
    const layout = layoutFlowGraph(graph, 343);
    const gum = layout.flows.find(({ target }) => target.id === 'expense:other');
    expect(gum?.thickness).toBe(1);
    expectUsableLayout(graph, 343);
  });

  it('connects the edges of the Nodes (AC-12)', () => {
    const { nodes, flows } = layoutFlowGraph(golden('F1'), 343);
    const nodeOf = (id: string) => nodes.find(({ node }) => node.id === id);
    expect(flows).toHaveLength(16);
    for (const { source, target, sourceX, targetX, sourceY, targetY, thickness } of flows) {
      const [from, to] = [nodeOf(source.id), nodeOf(target.id)];
      expect(sourceX).toBe((from?.x ?? NaN) + (from?.width ?? NaN));
      expect(targetX).toBe(to?.x);
      expect(thickness).toBeGreaterThanOrEqual(1);
      expect(sourceY).toBeGreaterThanOrEqual((from?.y ?? NaN) - EPSILON);
      expect(targetY).toBeLessThanOrEqual((to?.y ?? NaN) + (to?.height ?? NaN) + EPSILON);
    }
  });

  it('leaves most of a large Flow free to tap (AC-19)', () => {
    const { nodes, flows } = layoutFlowGraph(golden('F1'), 343);
    const [grossToTakeHome] = flows;
    const grossPay = nodes.find(({ node }) => node.id === 'gross-pay');
    expect(grossPay?.height).toBeGreaterThan(200);
    expect(grossPay?.touchArea.height).toBe(44);
    expect(grossToTakeHome?.thickness).toBeGreaterThan(3 * 44);
  });

  it('leaves out Nodes without a Flow, and does not change the FlowGraph', () => {
    const graph = golden('F1');
    const before = structuredClone(graph);
    const { nodes } = layoutFlowGraph(graph, 343);
    expect(nodes).toHaveLength(17);
    expect(nodes.some(({ node }) => node.id === 'tax:state')).toBe(false);
    expect(graph).toEqual(before);
  });

  it('is empty when there are no Flows', () => {
    expect(layoutFlowGraph(golden('F8'), 343)).toEqual({
      width: 343,
      height: 0,
      nodes: [],
      flows: [],
    });
  });

  it('is usable for any FlowGraph from 288 to 736px wide (AC-10)', () => {
    fc.assert(
      fc.property(profileArbitrary(), fc.integer({ min: 288, max: 736 }), (profile, width) => {
        const graph = buildFlowGraph(profile, taxYear2026);
        fc.pre(graph.flows.length > 0);
        expectUsableLayout(graph, width);
      }),
    );
  });
});

describe('flowRibbon', () => {
  it('is a closed shape from the source edge to the target edge', () => {
    expect(flowRibbon({ sourceX: 10, targetX: 110, sourceY: 50, targetY: 80, thickness: 20 })).toBe(
      'M10,40C60,40 60,70 110,70L110,90C60,90 60,60 10,60Z',
    );
  });
});
