import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { scenarioGoldenCases } from '@/engine/__fixtures__/scenarios';
import type { DollarView } from '@/features/projections/chartPoints';
import { DebtsComparison } from '@/features/scenarios/DebtsComparison';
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
) =>
  render(
    <MemoryRouter>
      <DebtsComparison comparison={shown} profile={profile} view={view} />
    </MemoryRouter>,
  );

const items = (name: string) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((item) => [...item.querySelectorAll('p')].map((line) => line.textContent));

describe('DebtsComparison (AC-18)', () => {
  it("shows both payoffs, and how much sooner and cheaper, in Today's dollars", () => {
    show('todaysDollars');
    expect(items('Debts')).toEqual(
      [
        [
          'Home loan',
          'No changes: Paid off in November 2056 · Estimated interest until then: $169,498. That is after the year you turn 67.',
          'With changes: Paid off in November 2047 · Estimated interest until then: $122,292',
          '9 years sooner',
          'An estimated $47,206 less interest',
        ],
        [
          'Card',
          'No changes: Paid off in May 2046 · Estimated interest until then: $7,499',
          'With changes: Paid off in May 2046 · Estimated interest until then: $7,499',
          'No change',
        ],
      ].map((lines, index) => [c1Profile.debts[index]?.name, ...lines.slice(1)]),
    );
    const text = document.body.textContent;
    expect(text).toContain('No changes: All debts paid off in November 2056');
    expect(text).toContain('With changes: All debts paid off in November 2047');
    expect(text).toContain('No changes: Estimated interest paid by the end of 2053: $175,449');
    expect(text).toContain('With changes: Estimated interest paid by the end of 2053: $129,791');
    expect(text).toContain('Loan papers show interest in nominal dollars.');
  });

  it('changes every amount in Nominal', () => {
    show('nominal');
    const text = document.body.textContent;
    for (const amount of ['$231,677', '$151,876', '$8,887', '$237,009', '$160,763']) {
      expect(text).toContain(amount);
    }
    expect(text).not.toContain('$169,498');
    expect(text).not.toContain('Loan papers');
  });

  it('links each Debt to what it costs', () => {
    show('todaysDollars');
    expect(
      within(screen.getByRole('list', { name: 'Debts' }))
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual(c1Profile.debts.map(({ id, name }) => [name, `/debt/${id}`]));
    expect(screen.getAllByRole('link')[0]).toHaveClass('min-h-11');
  });

  it('writes names as plain text (EC-23)', () => {
    const debts = c1Profile.debts.map((debt) => ({ ...debt, name: '<b>Loan</b>' }));
    show('todaysDollars', comparison, { ...c1Profile, debts });
    expect(screen.getAllByRole('link', { name: '<b>Loan</b>' })).toHaveLength(2);
    expect(document.querySelector('b')).toBeNull();
  });

  it('says when a Debt is not paid off within 50 years (EC-7)', () => {
    const debts = comparison.baseline.debts.map((debt) => ({ ...debt, periodsToPayoff: null }));
    show('todaysDollars', { ...comparison, baseline: { ...comparison.baseline, debts } });
    const text = document.body.textContent;
    expect(text).toContain('No changes: Not paid off within 50 years');
    expect(text).toContain('Paid off within 50 years only with the extra payment');
    expect(text).not.toContain('No changes: All debts paid off');
  });

  it('is missing without a Debt', () => {
    const none = { ...comparison.scenario, debts: [] };
    const { container } = show('todaysDollars', { ...comparison, baseline: none, scenario: none });
    expect(container).toBeEmptyDOMElement();
  });
});
