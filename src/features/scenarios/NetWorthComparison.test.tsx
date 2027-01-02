import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { DollarView } from '@/features/projections/chartPoints';
import { NetWorthComparison } from '@/features/scenarios/NetWorthComparison';
import { scenarioGoldenCases } from '@/engine/__fixtures__/scenarios';
import { cents } from '@/engine/money';
import type { Comparison } from '@/schemas/comparison';
import { FinancialProfileSchema } from '@/schemas/profile';
import { runComparison } from '@/workers/runComparison';

const c1 = scenarioGoldenCases.find(({ id }) => id === 'C1');
if (!c1) {
  throw new Error('No golden case C1');
}
const profile = FinancialProfileSchema.parse(c1.profile);
const result = runComparison({ profile, horizonPeriods: c1.horizonPeriods, seed: c1.seed });
if (!result.ok) {
  throw new Error(result.reason);
}
const { comparison } = result;

const show = (view: DollarView, shown: Comparison = comparison) =>
  render(<NetWorthComparison comparison={shown} profile={profile} view={view} />);

const rowsOf = (name: string) =>
  within(screen.getByRole('table', { name, hidden: true }))
    .getAllByRole('row', { hidden: true })
    .map((row) => [...row.children].map((cell) => cell.textContent));

const gapList = () =>
  within(screen.getByRole('list', { name: /^Difference in net worth/ }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

describe('NetWorthComparison (AC-17)', () => {
  it('shows both Bands at the end in two columns', () => {
    show('todaysDollars');
    expect(screen.getByText('By the end of 2053, the year you turn 67')).toBeInTheDocument();
    expect(rowsOf('Net worth at the end')).toEqual([
      ['Simulations', 'No changes', 'With changes'],
      ['Pessimistic1 in 10 simulations ended lower', '$1,956,514', '$2,073,060'],
      ['Medianhalf ended lower, half higher', '$2,494,292', '$2,643,947'],
      ['Optimistic1 in 10 ended higher', '$3,402,716', '$3,627,711'],
    ]);
  });

  it('shows the NetWorthGap with its signs, labels and note', () => {
    show('todaysDollars');
    expect(gapList()).toEqual([
      'Pessimistic1 in 10 simulations had a lower difference+$94,987',
      'Medianhalf lower, half higher+$149,146',
      'Optimistic1 in 10 had a higher one+$251,479',
    ]);
    expect(
      screen.getByText(/These aren't the differences between the rows above/),
    ).toBeInTheDocument();
  });

  it('has the 29 points of the chart as a table', () => {
    show('todaysDollars');
    const rows = rowsOf('Difference in net worth over time');
    expect(rows).toHaveLength(30);
    expect(rows[1]).toEqual(['Today', '$0', '$0', '$0']);
    expect(rows.at(-1)).toEqual(['2053, 67', '+$94,987', '+$149,146', '+$251,479']);
  });

  it('changes all of them in Nominal (AC-22)', () => {
    show('nominal');
    const text = document.body.textContent;
    for (const amount of ['$4,356,701', '$5,554,208', '$7,577,056']) {
      expect(text).toContain(amount);
    }
    for (const amount of ['$2,494,292', '$2,643,947', '+$149,146']) {
      expect(text).not.toContain(amount);
    }
    expect(rowsOf('Difference in net worth over time').at(-1)?.[2]).not.toBe('+$149,146');
  });

  it('writes a minus sign below 0, and $0 without a difference (EC-15, EC-16)', () => {
    const gap = (p10: number, p50: number, p90: number) => {
      const band = { p10: cents(p10), p50: cents(p50), p90: cents(p90) };
      const series = comparison.netWorthGap.nominal.map(() => band);
      return { ...comparison, netWorthGap: { nominal: series, todaysDollars: series } };
    };
    show('todaysDollars', gap(-500_000, 0, 100_000));
    expect(gapList().map((item) => /[+-]?\$[\d,]+$/.exec(item)?.[0])).toEqual([
      '-$5,000',
      '$0',
      '+$1,000',
    ]);
  });

  it('hides the chart, with its line at 0, from screen readers', () => {
    const { container } = show('todaysDollars');
    const chart = container.querySelector('svg')?.closest('[aria-hidden="true"]');
    expect(chart?.querySelector('.recharts-reference-line')).not.toBeNull();
    expect(chart?.querySelector('[tabindex="0"]')).toBeNull();
    expect(container.querySelector('table')?.closest('[aria-hidden="true"]')).toBeNull();
  });
});
