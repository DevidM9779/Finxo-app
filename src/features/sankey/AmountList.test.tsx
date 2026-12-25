import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { graphOf } from '@/features/sankey/__fixtures__/goldenGraph';
import { AmountList } from '@/features/sankey/AmountList';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';

function renderList() {
  const onSelect = vi.fn<(nodeId: string) => void>();
  render(<AmountList graph={graphOf(sampleProfile)} profile={sampleProfile} onSelect={onSelect} />);
  return { onSelect, summary: screen.getByText('All amounts as a list') };
}

describe('AmountList (AC-18)', () => {
  it('is closed at first', async () => {
    const user = userEvent.setup();
    const { summary } = renderList();
    expect(summary).toBeVisible();
    expect(screen.getByText('Housing')).not.toBeVisible();
    await user.click(summary);
    expect(screen.getByText('Housing')).toBeVisible();
  });

  it('shows every Node under its heading, also the ones at $0.00 (EC-2)', async () => {
    const user = userEvent.setup();
    const { summary } = renderList();
    await user.click(summary);

    const groups = screen.getAllByRole('heading').map((heading) => ({
      heading: heading.textContent,
      rows: within(screen.getByRole('list', { name: heading.textContent }))
        .getAllByRole('button')
        .map((row) => row.textContent),
    }));
    expect(groups).toEqual([
      {
        heading: 'Income',
        rows: ['Gross pay $8,000.00', 'Other income $400.00', 'Employer match $240.00'],
      },
      {
        heading: 'Before tax',
        rows: ['401(k) $740.00', 'HSA $150.00', 'Benefit premiums $50.00'],
      },
      {
        heading: 'Taxes',
        rows: [
          'Federal tax $870.17',
          'Social Security $483.60',
          'Medicare $113.10',
          'State tax $0.00',
        ],
      },
      { heading: 'Take-home pay', rows: ['Take-home pay $6,233.13'] },
      { heading: 'Expenses', rows: ['Housing $500.00', 'Groceries $600.00', 'Dining $450.00'] },
      { heading: 'Debt payments', rows: ['Home loan $1,199.10', 'Credit card $150.00'] },
      { heading: 'Savings and investments', rows: ['Roth IRA $100.00'] },
      { heading: "What's left", rows: ['Unallocated $3,234.03'] },
    ]);
    expect(groups.flatMap(({ rows }) => rows)).toHaveLength(18);
  });

  it('selects the Node of a row, and each row is at least 44px tall', async () => {
    const user = userEvent.setup();
    const { onSelect, summary } = renderList();
    await user.click(summary);
    await user.click(screen.getByRole('button', { name: /^State tax/ }));
    await user.click(screen.getByRole('button', { name: /^Home loan/ }));
    expect(onSelect.mock.calls).toEqual([['tax:state'], [`debt:${sampleIds.homeLoan}`]]);

    // jsdom has no layout, so this checks the class for 44px.
    for (const target of [...screen.getAllByRole('button'), summary]) {
      expect(target).toHaveClass('min-h-11');
    }
  });
});
