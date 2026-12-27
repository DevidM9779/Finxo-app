import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { DollarView } from '@/features/projections/chartPoints';
import { DebtsSection } from '@/features/projections/DebtsSection';
import { sampleProfile } from '@/schemas/__fixtures__/profile';
import type { FinancialProfile } from '@/schemas/profile';
import { runProjection } from '@/workers/runProjection';

const show = (view: DollarView, profile: FinancialProfile = sampleProfile) => {
  const result = runProjection({ profile, horizonPeriods: 325, seed: 1 });
  if (!result.ok) {
    throw new Error(result.reason);
  }
  return render(<DebtsSection projection={result.projection} profile={profile} view={view} />);
};

const itemTexts = () => screen.getAllByRole('listitem').map((item) => item.textContent);

describe('DebtsSection (AC-20)', () => {
  it("gives each payoff and interest in Today's dollars, and says how to compare", () => {
    show('todaysDollars');
    expect(screen.getByRole('heading', { name: 'Debts' })).toBeInTheDocument();
    expect(itemTexts()).toEqual([
      'Home loanPaid off in November 2056 · Estimated interest until then: $169,498That is after the year you turn 67.',
      'Credit cardPaid off in May 2046 · Estimated interest until then: $7,499',
    ]);
    expect(screen.getByText('All debts paid off in November 2056')).toBeInTheDocument();
    expect(
      screen.getByText('Estimated interest paid by the end of 2053: $175,449'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Loan papers show interest in nominal dollars. Switch to Nominal to compare.',
      ),
    ).toBeInTheDocument();
  });

  it('shows Nominal amounts, without the line about Today’s dollars', () => {
    show('nominal');
    expect(itemTexts()[0]).toContain('$231,677');
    expect(itemTexts()[1]).toContain('$8,887');
    expect(
      screen.getByText('Estimated interest paid by the end of 2053: $237,009'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Switch to Nominal/)).not.toBeInTheDocument();
  });

  it('says "Paid off" for a balance of 0, without a month for all Debts (EC-4)', () => {
    show('todaysDollars', {
      ...sampleProfile,
      debts: sampleProfile.debts.map((debt) => ({ ...debt, balance: 0 as typeof debt.balance })),
      scenarios: [],
    });
    const [first] = screen.getAllByRole('listitem');
    if (!first) {
      throw new Error('No Debt is listed.');
    }
    expect(within(first).getByText('Paid off')).toBeInTheDocument();
    expect(screen.queryByText(/All debts paid off/)).not.toBeInTheDocument();
  });

  it('is left out without Debts (EC-3)', () => {
    const { container } = show('todaysDollars', {
      ...sampleProfile,
      debts: [],
      assets: [],
      scenarios: [],
    });
    expect(container).toBeEmptyDOMElement();
  });
});
