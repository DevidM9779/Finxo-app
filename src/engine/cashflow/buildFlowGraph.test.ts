import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { flowGraphGoldenCases } from '@/engine/__fixtures__/flowGraphs';
import { buildFlowGraph } from '@/engine/cashflow/buildFlowGraph';
import { firstDebtPayment } from '@/engine/cashflow/firstDebtPayment';
import { toTaxInput } from '@/engine/profileInputs';
import { estimateTaxes } from '@/engine/tax/estimateTaxes';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { rawSampleProfile, sampleIds, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FlowGraphSchema, type FlowNode } from '@/schemas/flowGraph';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import { ExpenseCategorySchema, preTaxKind } from '@/schemas/profileItems';

const build = (rawProfile: unknown) =>
  buildFlowGraph(FinancialProfileSchema.parse(rawProfile), taxYear2026);

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value) as unknown[]) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }
  return value;
}

const sum = (amounts: readonly number[]) => amounts.reduce((total, amount) => total + amount, 0);

const goldenCases = (ids: readonly string[]) =>
  flowGraphGoldenCases.filter(({ id }) => ids.includes(id));

/** Where each Node belongs in the order of AC-9. */
function rank(node: FlowNode): number {
  switch (node.kind) {
    case 'pool':
      return 0;
    case 'income':
      return { 'gross-pay': 1, 'other-income': 2, 'employer-match': 3 }[node.id];
    case 'shortfall':
      return 4;
    case 'account':
      return node.preTax ? 5 : 30;
    case 'tax':
      return { federal: 7, socialSecurity: 8, medicare: 9, state: 10 }[node.component];
    case 'expense':
      return node.group === 'benefit-premiums'
        ? 6
        : 11 + ExpenseCategorySchema.options.indexOf(node.group);
    case 'debt':
      return 29;
    case 'unallocated':
      return 31;
  }
}

describe('buildFlowGraph', () => {
  it.each(goldenCases(['F1', 'F3', 'F7']))('golden $id: $description', ({ profile, expected }) => {
    expect(build(profile)).toEqual(expected);
  });

  it('keeps the Node of an item at 0, without a Flow (EC-2)', () => {
    const { nodes, flows } = build({
      ...rawSampleProfile,
      otherIncomes: [{ id: sampleIds.rentalIncome, name: 'Rental income', monthlyAmount: 0 }],
      expenses: [{ id: sampleIds.housing, name: 'Rent', category: 'housing', monthlyAmount: 0 }],
      accounts: rawSampleProfile.accounts.map((account) => ({
        ...account,
        monthlyContribution: 0,
      })),
      scenarios: [],
    });
    for (const id of [
      'other-income',
      'employer-match',
      'expense:housing',
      `account:${sampleIds.account401k}`,
      `account:${sampleIds.rothIra}`,
    ]) {
      expect(nodes.find((node) => node.id === id)).toMatchObject({ amount: 0 });
      expect(flows.filter(({ source, target }) => source === id || target === id)).toEqual([]);
    }
  });

  it('marks a TaxOverride of 0 as an override (EC-7)', () => {
    const { nodes, flows } = build({
      ...rawSampleProfile,
      assumptions: { ...rawSampleProfile.assumptions, taxOverrides: { federal: 0 } },
    });
    expect(nodes.find(({ id }) => id === 'tax:federal')).toMatchObject({
      amount: 0,
      source: 'override',
    });
    expect(flows.some(({ target }) => target === 'tax:federal')).toBe(false);
  });

  it('adds up the Expenses of one category in one Node', () => {
    const { nodes, flows } = build({
      ...rawSampleProfile,
      expenses: [
        ...rawSampleProfile.expenses,
        { id: testId(90), name: 'Home repairs', category: 'housing', monthlyAmount: 12_345 },
      ],
    });
    expect(nodes.filter(({ id }) => id === 'expense:housing')).toEqual([
      { kind: 'expense', id: 'expense:housing', group: 'housing', amount: 62_345 },
    ]);
    expect(flows.filter(({ target }) => target === 'expense:housing')).toEqual([
      { source: 'take-home-pay', target: 'expense:housing', amount: 62_345 },
    ]);
  });

  it('returns a valid FlowGraph with unique Nodes in a fixed order (AC-9)', () => {
    fc.assert(
      fc.property(profileArbitrary(), (profile) => {
        const graph = buildFlowGraph(profile, taxYear2026);
        expect(FlowGraphSchema.parse(graph)).toEqual(graph);

        const ranks = graph.nodes.map(rank);
        expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
        expect(new Set(graph.nodes.map(({ id }) => id)).size).toBe(graph.nodes.length);

        // Debts and Accounts all have a Node, in profile order.
        const debtIds = graph.nodes.flatMap((node) => (node.kind === 'debt' ? [node.debtId] : []));
        expect(debtIds).toEqual(profile.debts.map(({ id }) => id));
        const accountNodes = graph.nodes.filter((node) => node.kind === 'account');
        expect(accountNodes).toHaveLength(profile.accounts.length);
      }),
    );
  });

  it.each(goldenCases(['F2', 'F4', 'F5', 'F6', 'F8', 'F9']))(
    'golden $id: $description',
    ({ profile, expected }) => {
      expect(build(profile)).toEqual(expected);
    },
  );

  it('always balances (AC-7)', () => {
    fc.assert(
      fc.property(profileArbitrary(), (profile) => {
        const { nodes, flows } = buildFlowGraph(profile, taxYear2026);
        const amountOf = (id: string) => nodes.find((node) => node.id === id)?.amount ?? 0;
        const into = (id: string) =>
          sum(flows.filter(({ target }) => target === id).map(({ amount }) => amount));
        const outOf = (id: string) =>
          sum(flows.filter(({ source }) => source === id).map(({ amount }) => amount));

        expect(outOf('take-home-pay')).toBe(into('take-home-pay'));
        for (const { id, kind, amount } of nodes) {
          if (kind === 'income' || kind === 'shortfall') {
            expect([id, into(id), outOf(id)]).toEqual([id, 0, amount]);
          } else if (kind !== 'pool') {
            expect([id, into(id), outOf(id)]).toEqual([id, amount, 0]);
          }
        }

        const [unallocated, shortfall] = [amountOf('unallocated'), amountOf('shortfall')];
        expect(Math.min(unallocated, shortfall)).toBe(0);
        const { takeHomePay } = estimateTaxes(toTaxInput(profile), taxYear2026);
        const fromTakeHomePay = profile.accounts.filter((account) => preTaxKind(account) === null);
        expect(unallocated - shortfall).toBe(
          takeHomePay +
            sum(profile.otherIncomes.map(({ monthlyAmount }) => monthlyAmount)) -
            sum(profile.expenses.map(({ monthlyAmount }) => monthlyAmount)) -
            sum(profile.debts.map((debt) => firstDebtPayment(debt).payment)) -
            sum(fromTakeHomePay.map(({ monthlyContribution }) => monthlyContribution)),
        );

        const ids = new Set(nodes.map(({ id }) => id));
        const pairs = flows.map(({ source, target }) => `${source} > ${target}`);
        expect(new Set(pairs).size).toBe(flows.length);
        for (const { source, target, amount } of flows) {
          expect(amount).toBeGreaterThan(0);
          expect(ids.has(source) && ids.has(target)).toBe(true);
        }
      }),
    );
  });

  it('depends only on money that moves this month, and changes nothing (AC-8)', () => {
    fc.assert(
      fc.property(profileArbitrary(), profileArbitrary(), (profile, other) => {
        const { filingStatus, stateTaxRateBps, taxOverrides } = profile.assumptions;
        // Another Start month, birth year, Assets, Scenarios and growth Assumptions.
        const sameMoney: FinancialProfile = {
          ...other,
          earners: profile.earners,
          otherIncomes: profile.otherIncomes,
          expenses: profile.expenses,
          debts: profile.debts,
          accounts: profile.accounts,
          assumptions: { ...other.assumptions, filingStatus, stateTaxRateBps, taxOverrides },
        };
        expect(buildFlowGraph(deepFreeze(sameMoney), taxYear2026)).toEqual(
          buildFlowGraph(deepFreeze(profile), taxYear2026),
        );
      }),
    );
  });

  it('throws a RangeError for amounts it cannot add exactly (EC-8)', () => {
    const [you] = rawSampleProfile.earners;
    const tooMuch = { ...you, grossMonthlyIncome: Number.MAX_SAFE_INTEGER };
    expect(() => build({ ...rawSampleProfile, earners: [tooMuch] })).toThrow(RangeError);
  });
});
