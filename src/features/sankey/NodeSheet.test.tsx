import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { cents } from '@/engine/money';
import { graphOf, nodeIn } from '@/features/sankey/__fixtures__/goldenGraph';
import { NodeSheet } from '@/features/sankey/NodeSheet';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';
import type { FinancialProfile } from '@/schemas/profile';

function renderSheet(profile: FinancialProfile, nodeId: string) {
  const graph = graphOf(profile);
  render(
    <NodeSheet
      node={nodeIn(graph, nodeId)}
      graph={graph}
      profile={profile}
      onClose={vi.fn()}
      onSaved={vi.fn()}
    />,
  );
  return screen.getByRole('dialog');
}

/** The rows of the breakdown as text, for example "Interest: $100.00". */
const rowsIn = (sheet: HTMLElement) =>
  within(sheet)
    .getAllByRole('term')
    .map((term) => `${term.textContent}: ${term.nextElementSibling?.textContent ?? ''}`);

const cardId = `debt:${sampleIds.creditCard}`;

describe('NodeSheet', () => {
  it('shows the name, amount, breakdown and Tip of a card (AC-20)', () => {
    const sheet = renderSheet(sampleProfile, cardId);
    expect(sheet).toHaveAccessibleName('Credit card');
    expect(sheet).toHaveTextContent('$150.00 a month');
    expect(rowsIn(sheet)).toEqual([
      'Payment: $150.00',
      'Interest: $100.00',
      'Principal: $50.00',
      'Balance: $5,000.00',
      'APR: 24%',
      'Minimum payment: $150.00',
    ]);
    expect(sheet).toHaveTextContent('An estimated $100.00 of this payment is interest.');
  });

  it('shows both parts of Take-home pay, with the signs of the first one', () => {
    const sheet = renderSheet(sampleProfile, 'take-home-pay');
    expect(rowsIn(sheet)).toEqual([
      'Gross pay: $8,000.00',
      'Pre-tax deductions: −$700.00',
      'Estimated taxes: −$1,466.87',
      'Other income: +$400.00',
      'Expenses: $1,550.00',
      'Debt payments: $1,349.10',
      'Savings and investments: $100.00',
      'Unallocated: $3,234.03',
    ]);
    expect(within(sheet).getByRole('heading', { name: 'Where it goes' })).toBeInTheDocument();
  });

  it("edits a tax, and marks the user's own amount (AC-22)", () => {
    const { assumptions } = sampleProfile;
    const taxOverrides = { federal: cents(40_000) };
    const sheet = renderSheet(
      { ...sampleProfile, assumptions: { ...assumptions, taxOverrides } },
      'tax:federal',
    );
    expect(rowsIn(sheet)).toContain('Based on: Your own amount');
    expect(within(sheet).getByLabelText('Your own monthly amount')).toHaveValue('400.00');
    expect(within(sheet).getByLabelText('Filing status')).toHaveClass('min-h-11');
    expect(within(sheet).getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('says when the MinimumPayment replaces a fixed payment (EC-5)', () => {
    const debts = sampleProfile.debts.map((debt) =>
      debt.form === 'revolving'
        ? { ...debt, paymentPlan: { kind: 'fixed' as const, monthlyPayment: cents(10_000) } }
        : debt,
    );
    expect(renderSheet({ ...sampleProfile, debts }, cardId)).toHaveTextContent(
      'The minimum on this card is an estimated $150.00, so the picture uses that instead of $100.00.',
    );
  });

  it.each(['take-home-pay', 'employer-match', 'unallocated', cardId, `debt:${sampleIds.homeLoan}`])(
    'has no fields and no Save button for %s (AC-24)',
    (nodeId) => {
      const sheet = renderSheet(sampleProfile, nodeId);
      expect(within(sheet).queryByRole('textbox')).toBeNull();
      expect(within(sheet).queryByRole('button', { name: 'Save' })).toBeNull();
    },
  );
});
