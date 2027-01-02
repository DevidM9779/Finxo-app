import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { scenarioGoldenCases } from '@/engine/__fixtures__/scenarios';
import type { DollarView } from '@/features/projections/chartPoints';
import { EquityComparison } from '@/features/scenarios/EquityComparison';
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
) => render(<EquityComparison comparison={shown} profile={profile} view={view} />);

const items = (name: string) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((item) => [...item.querySelectorAll('p')].map((line) => line.textContent));

describe('EquityComparison (AC-19)', () => {
  it('shows Equity at the end for both, per Asset with a linked Debt', () => {
    show('todaysDollars');
    expect(screen.getByRole('heading', { name: 'Equity' })).toBeInTheDocument();
    expect(screen.getByText('By the end of 2053.')).toBeInTheDocument();
    expect(items('Equity')).toEqual([['No changes: $307,749', 'With changes: $325,000']]);
  });

  it('changes both in Nominal', () => {
    show('nominal');
    expect(items('Equity')).toEqual([['No changes: $685,285', 'With changes: $723,699']]);
  });

  it('is missing without a linked Debt', () => {
    const none = { ...comparison.scenario, equity: [] };
    const { container } = show('todaysDollars', { ...comparison, baseline: none, scenario: none });
    expect(container).toBeEmptyDOMElement();
  });
});
