import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import type { DollarView } from '@/features/projections/chartPoints';
import { NetWorthSection } from '@/features/projections/NetWorthSection';
import { sampleProfile } from '@/schemas/__fixtures__/profile';
import type { Projection } from '@/schemas/projection';
import { runProjection } from '@/workers/runProjection';

const result = runProjection({ profile: sampleProfile, horizonPeriods: 325, seed: 1 });
if (!result.ok) {
  throw new Error(result.reason);
}
const p1 = result.projection;

const show = (view: DollarView, projection: Projection = p1) =>
  render(
    <MemoryRouter>
      <NetWorthSection projection={projection} profile={sampleProfile} view={view} />
    </MemoryRouter>,
  );

const text = () => document.body.textContent;

describe('NetWorthSection (AC-18, AC-19, AC-23)', () => {
  it("shows today, the Band at the end and its labels in Today's dollars", () => {
    show('todaysDollars');
    expect(screen.getByRole('heading', { name: 'Net worth' })).toBeInTheDocument();
    expect(screen.getByText('By the end of 2053, the year you turn 67')).toBeInTheDocument();
    const band = screen.getByRole('list', { name: 'Net worth at the end' });
    expect(
      within(band)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Pessimistic1 in 10 simulations ended lower$1,956,514',
      'Medianhalf ended lower, half higher$2,494,292',
      'Optimistic1 in 10 ended higher$3,402,716',
    ]);
    expect(text()).toContain('Today$171,000');
  });

  it('lists what the Net worth is made of, without an UncoveredShortfall of 0', () => {
    show('todaysDollars');
    const parts = screen.getByRole('list', { name: 'What it is made of at the end' });
    expect(
      within(parts)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Accounts$1,630,765 / $2,168,543 / $3,076,967', 'Assets$343,000', 'Debts$17,251']);
  });

  it('changes every amount in Nominal', () => {
    show('nominal');
    for (const amount of [
      '$4,356,701',
      '$5,554,208',
      '$7,577,056',
      '$3,631,334 / $4,828,841 / $6,851,690',
      '$763,781',
      '$38,414',
    ]) {
      expect(text()).toContain(amount);
    }
    expect(text()).not.toContain('$2,494,292');
  });

  it('has the 29 points of the chart as a table', () => {
    show('todaysDollars');
    const table = screen.getByRole('table', { hidden: true });
    // One header row, then one row per point.
    expect(within(table).getAllByRole('row', { hidden: true })).toHaveLength(30);
    expect(within(table).getByText('Today')).toBeInTheDocument();
    expect(screen.getByText('Show as a table')).toHaveClass('min-h-11');
  });

  it('hides the chart from screen readers, and not the table', () => {
    const { container } = show('todaysDollars');
    const chart = container.querySelector('svg')?.closest('[aria-hidden="true"]');
    expect(chart).not.toBeNull();
    expect(chart?.querySelector('[tabindex="0"]')).toBeNull();
    expect(container.querySelector('table')?.closest('[aria-hidden="true"]')).toBeNull();
  });

  it('draws the Band as an area and the median as a line (AC-18)', () => {
    const { container } = show('todaysDollars');
    const area = container.querySelectorAll('.recharts-area-area');
    const line = container.querySelectorAll('.recharts-line-curve');
    expect(area).toHaveLength(1);
    expect(line).toHaveLength(1);
    expect(area[0]?.getAttribute('d')).toMatch(/^M/);
    expect(line[0]?.getAttribute('d')).toMatch(/^M/);
  });

  it('shows the UncoveredShortfall when its p90 is above 0, and a negative Net worth', () => {
    const nominal = p1.rows.nominal.map((row) => ({
      ...row,
      netWorth: { p10: -500_000, p50: -200_000, p90: 100_000 } as typeof row.netWorth,
      uncoveredShortfall: { p10: 0, p50: 0, p90: 300_000 } as typeof row.uncoveredShortfall,
    }));
    const { container } = show('nominal', { ...p1, rows: { ...p1.rows, nominal } });
    const parts = screen.getByRole('list', { name: 'What it is made of at the end' });
    expect(within(parts).getByText('Uncovered shortfall').closest('li')?.textContent).toBe(
      'Uncovered shortfall$0 / $0 / $3,000',
    );
    // A negative Net worth, in the table and on the chart's axis (EC-7).
    const table = screen.getByRole('table', { hidden: true });
    expect(within(table).getAllByRole('cell', { name: '-$5,000', hidden: true })).toHaveLength(28);
    const ticks = [...container.querySelectorAll('.recharts-cartesian-axis-tick-value')];
    expect(ticks.some((tick) => tick.textContent.startsWith('-$'))).toBe(true);
  });

  it('names the SpareCash and links to "Your numbers" (AC-24)', () => {
    show('todaysDollars');
    expect(text()).toContain("This assumes the $3,234.03 a month you haven't assigned");
    expect(screen.getByRole('link', { name: 'Your numbers' })).toHaveAttribute('href', '/numbers');
  });
});
