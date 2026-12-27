import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AccountsSection } from '@/features/projections/AccountsSection';
import type { DollarView } from '@/features/projections/chartPoints';
import { sampleProfile } from '@/schemas/__fixtures__/profile';
import { runProjection } from '@/workers/runProjection';

const result = runProjection({ profile: sampleProfile, horizonPeriods: 325, seed: 1 });
if (!result.ok) {
  throw new Error(result.reason);
}
const p1 = result.projection;

const show = (view: DollarView, projection = p1) =>
  render(<AccountsSection projection={projection} profile={sampleProfile} view={view} />);

const itemTexts = () => screen.getAllByRole('listitem').map((item) => item.textContent);

describe('AccountsSection (AC-21)', () => {
  it('shows the Band of each Account at the end, with the simulated pot', () => {
    show('todaysDollars');
    expect(screen.getByRole('heading', { name: 'Accounts' })).toBeInTheDocument();
    expect(itemTexts()).toEqual([
      '401(k)$376,007 / $736,766 / $1,464,359',
      'HSA$42,919 / $54,081 / $68,645',
      'Roth IRA$52,346 / $88,204 / $152,978',
      'Cash savings (simulated)$1,014,121 / $1,262,191 / $1,578,205',
    ]);
  });

  it('shows Nominal amounts', () => {
    show('nominal');
    expect(itemTexts()[0]).toBe('401(k)$837,281 / $1,640,607 / $3,260,787');
  });

  it('is left out without an Account to show', () => {
    const { container } = show('nominal', { ...p1, accounts: [] });
    expect(container).toBeEmptyDOMElement();
  });
});
