import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { cents } from '@/engine/money';
import type { OpenSheet } from '@/features/items/itemsStore';
import type { OpenChangeForm } from '@/features/scenarios/scenarioStore';
import { goldenProfile, graphOf, nodeIn } from '@/features/sankey/__fixtures__/goldenGraph';
import { NodeSheet } from '@/features/sankey/NodeSheet';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

const onOpenItem = vi.fn<(sheet: OpenSheet) => void>();
const onTryChange = vi.fn<(form: OpenChangeForm) => void>();

function renderSheet(profile: FinancialProfile, nodeId: string) {
  const graph = graphOf(profile);
  render(
    <MemoryRouter>
      <NodeSheet
        node={nodeIn(graph, nodeId)}
        graph={graph}
        profile={profile}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        onOpenItem={onOpenItem}
        onTryChange={onTryChange}
      />
    </MemoryRouter>,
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

describe('the item forms behind a Node (spec 006, AC-25)', () => {
  /** The buttons and links that lead to a form or to "Your numbers". */
  const shortcutsIn = (sheet: HTMLElement) =>
    [...within(sheet).queryAllByRole('button'), ...within(sheet).queryAllByRole('link')]
      .map((control) => control.textContent)
      // Close has an icon and no text. Save belongs to the quick fields of spec 005.
      .filter((text) => text !== '' && text !== 'Save');

  it.each([
    ['gross-pay', 'Edit You', { kind: 'edit', list: 'earners', id: sampleIds.you }],
    ['gross-pay', 'Add earner', { kind: 'add', list: 'earners' }],
    ['expense:benefit-premiums', 'Edit You', { kind: 'edit', list: 'earners', id: sampleIds.you }],
    [
      'other-income',
      'Edit Rental income',
      { kind: 'edit', list: 'otherIncomes', id: sampleIds.rentalIncome },
    ],
    ['other-income', 'Add other income', { kind: 'add', list: 'otherIncomes' }],
    [
      'expense:housing',
      'Edit Property tax and insurance',
      { kind: 'edit', list: 'expenses', id: sampleIds.housing },
    ],
    ['expense:housing', 'Add expense', { kind: 'add', list: 'expenses', category: 'housing' }],
    [cardId, 'Edit details', { kind: 'edit', list: 'debts', id: sampleIds.creditCard }],
    [
      `account:${sampleIds.rothIra}`,
      'Edit details',
      { kind: 'edit', list: 'accounts', id: sampleIds.rothIra },
    ],
    [
      'employer-match',
      'Edit 401(k)',
      { kind: 'edit', list: 'accounts', id: sampleIds.account401k },
    ],
  ] as const)('%s: "%s" opens its form', async (nodeId, name, expected) => {
    onOpenItem.mockClear();
    const sheet = renderSheet(sampleProfile, nodeId);
    await userEvent.setup().click(within(sheet).getByRole('button', { name }));
    expect(onOpenItem.mock.calls).toEqual([[expected]]);
  });

  it.each([
    ['gross-pay', ['Edit You', 'Add earner']],
    ['expense:benefit-premiums', ['Edit You']],
    ['other-income', ['Edit Rental income', 'Add other income']],
    ['expense:housing', ['Edit Property tax and insurance', 'Add expense', 'Try a change']],
    [cardId, ['Edit details', 'Try a change', 'What this debt costs']],
    [`account:${sampleIds.account401k}`, ['Edit details', 'Try a change']],
    ['employer-match', ['Edit 401(k)']],
    ['unallocated', ['Your numbers']],
    ['take-home-pay', []],
    ['tax:federal', []],
    ['tax:medicare', []],
  ])('%s has exactly the shortcuts %j', (nodeId, shortcuts) => {
    expect(shortcutsIn(renderSheet(sampleProfile, nodeId))).toEqual(shortcuts);
  });

  it('links a Shortfall to "Your numbers"', () => {
    const sheet = renderSheet(goldenProfile('F2'), 'shortfall');
    expect(shortcutsIn(sheet)).toEqual(['Your numbers']);
    expect(within(sheet).getByRole('link')).toHaveAttribute('href', '/numbers');
  });

  it('has no Add button for a list at its cap (EC-1)', () => {
    const couple = FinancialProfileSchema.parse({
      ...sampleProfile,
      earners: [
        ...sampleProfile.earners,
        { id: testId(50), name: 'Sam', grossMonthlyIncome: 300_000, benefitPremiums: 0 },
      ],
      assumptions: { ...sampleProfile.assumptions, filingStatus: 'married-filing-jointly' },
    });
    expect(shortcutsIn(renderSheet(couple, 'gross-pay'))).toEqual(['Edit You', 'Edit Sam']);
    expect(screen.queryByText(/You've reached the limit/)).toBeNull();
  });

  it('says why there is no Add button (EC-1)', () => {
    const otherIncomes = Array.from({ length: 20 }, (_, index) => ({
      id: testId(200 + index),
      name: `Income ${String(index + 1)}`,
      monthlyAmount: 100,
    }));
    const full = FinancialProfileSchema.parse({ ...sampleProfile, otherIncomes });
    const sheet = renderSheet(full, 'other-income');
    expect(shortcutsIn(sheet)).toHaveLength(20);
    expect(sheet).toHaveTextContent("You've reached the limit of 20 other incomes.");
  });
});

describe('a Change behind a Node (spec 008, AC-30)', () => {
  it.each([
    [cardId, { kind: 'add', change: 'extra-payment', targetId: sampleIds.creditCard }],
    [
      `account:${sampleIds.rothIra}`,
      { kind: 'add', change: 'contribution-amount', targetId: sampleIds.rothIra },
    ],
    ['expense:housing', { kind: 'add', change: 'expense-amount', targetId: sampleIds.housing }],
  ] as const)('%s: "Try a change" opens its form, filled in', async (nodeId, expected) => {
    onTryChange.mockClear();
    const sheet = renderSheet(sampleProfile, nodeId);
    await userEvent.setup().click(within(sheet).getByRole('button', { name: 'Try a change' }));
    expect(onTryChange.mock.calls).toEqual([[expected]]);
  });

  it('offers both Expenses of a category first, with none chosen', async () => {
    onTryChange.mockClear();
    const second = { ...sampleProfile.expenses[0], id: testId(200), name: 'Repairs' };
    const profile = FinancialProfileSchema.parse({
      ...sampleProfile,
      expenses: [...sampleProfile.expenses, second],
    });
    const sheet = renderSheet(profile, 'expense:housing');
    await userEvent.setup().click(within(sheet).getByRole('button', { name: 'Try a change' }));
    expect(onTryChange.mock.calls).toEqual([
      [{ kind: 'add', change: 'expense-amount', first: [sampleIds.housing, testId(200)] }],
    ]);
  });

  it('links a Debt to what it costs', () => {
    const sheet = renderSheet(sampleProfile, cardId);
    const link = within(sheet).getByRole('link', { name: 'What this debt costs' });
    expect(link).toHaveAttribute('href', `/debt/${sampleIds.creditCard}`);
    expect(link).toHaveClass('min-h-11');
  });

  it.each(['take-home-pay', 'gross-pay', 'expense:benefit-premiums', 'tax:federal', 'unallocated'])(
    'offers no Change for %s',
    (nodeId) => {
      const sheet = renderSheet(sampleProfile, nodeId);
      expect(within(sheet).queryByRole('button', { name: 'Try a change' })).toBeNull();
    },
  );
});

describe('a paid-off Debt (spec 008, EC-9)', () => {
  it('offers no "Try a change"', () => {
    // A Debt that owes nothing has no Flow, so the Node is that of the Debt while it was owed.
    const graph = graphOf(sampleProfile);
    const debts = sampleProfile.debts.map((debt) => ({ ...debt, balance: cents(0) }));
    render(
      <MemoryRouter>
        <NodeSheet
          node={nodeIn(graph, cardId)}
          graph={graph}
          profile={{ ...sampleProfile, debts, scenarios: [] }}
          onClose={vi.fn()}
          onSaved={vi.fn()}
          onOpenItem={onOpenItem}
          onTryChange={onTryChange}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: 'Try a change' })).toBeNull();
  });
});
