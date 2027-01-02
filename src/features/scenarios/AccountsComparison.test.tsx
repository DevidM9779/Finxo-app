import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { scenarioGoldenCases } from '@/engine/__fixtures__/scenarios';
import type { DollarView } from '@/features/projections/chartPoints';
import { AccountsComparison } from '@/features/scenarios/AccountsComparison';
import type { Comparison } from '@/schemas/comparison';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import { runComparison } from '@/workers/runComparison';

const c1 = scenarioGoldenCases.find(({ id }) => id === 'C1');
if (!c1) {
  throw new Error('No golden case C1');
}
const c1Profile = FinancialProfileSchema.parse(c1.profile);
const result = runComparison({
  profile: c1Profile,
  horizonPeriods: c1.horizonPeriods,
  seed: c1.seed,
});
if (!result.ok) {
  throw new Error(result.reason);
}
const { comparison } = result;

const show = (
  view: DollarView,
  shown: Comparison = comparison,
  profile: FinancialProfile = c1Profile,
) => render(<AccountsComparison comparison={shown} profile={profile} view={view} />);

const items = (name: string) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((item) => [...item.querySelectorAll('p')].map((line) => line.textContent));

describe('AccountsComparison (AC-19)', () => {
  const names = () =>
    within(screen.getByRole('list', { name: 'Accounts' }))
      .getAllByRole('listitem')
      .map((item) => item.querySelector('p')?.textContent);

  it('lists only the Accounts whose Band differs, with both Bands', () => {
    show('todaysDollars');
    expect(names()).toEqual([c1Profile.accounts[0]?.name, 'Cash savings (simulated)']);
    expect(items('Accounts').map((lines) => lines.slice(1))).toEqual([
      [
        'No changes: $376,007 / $736,766 / $1,464,359',
        'With changes: $434,469 / $849,374 / $1,682,432',
      ],
      [
        'No changes: $1,014,121 / $1,262,191 / $1,578,205',
        'With changes: $1,033,220 / $1,277,028 / $1,589,194',
      ],
    ]);
  });

  it('changes every Band in Nominal', () => {
    show('nominal');
    expect(items('Accounts').map((lines) => lines.slice(1))).toEqual([
      [
        'No changes: $837,281 / $1,640,607 / $3,260,787',
        'With changes: $967,461 / $1,891,357 / $3,746,383',
      ],
      [
        'No changes: $2,258,211 / $2,810,606 / $3,514,295',
        'With changes: $2,300,741 / $2,843,644 / $3,538,766',
      ],
    ]);
  });

  it('counts a simulated pot that only one side has as $0 on the other (EC-17)', () => {
    const baseline = {
      ...comparison.baseline,
      accounts: comparison.baseline.accounts.filter(({ accountId }) => accountId !== null),
    };
    show('todaysDollars', { ...comparison, baseline });
    expect(items('Accounts').at(-1)?.[1]).toBe('No changes: $0 / $0 / $0');
  });

  it('is missing when no Band differs', () => {
    const { container } = show('todaysDollars', { ...comparison, scenario: comparison.baseline });
    expect(container).toBeEmptyDOMElement();
  });
});
