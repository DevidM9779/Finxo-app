import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { cents } from '@/engine/money';
import type { DollarView } from '@/features/projections/chartPoints';
import { EquitySection } from '@/features/projections/EquitySection';
import { sampleProfile } from '@/schemas/__fixtures__/profile';
import type { FinancialProfile } from '@/schemas/profile';
import { runProjection } from '@/workers/runProjection';

const show = (view: DollarView, profile: FinancialProfile = sampleProfile) => {
  const result = runProjection({ profile, horizonPeriods: 325, seed: 1 });
  if (!result.ok) {
    throw new Error(result.reason);
  }
  return render(<EquitySection projection={result.projection} profile={profile} view={view} />);
};

describe('EquitySection (AC-21)', () => {
  it('shows Equity today and at the end of each financed Asset, and no other Asset', () => {
    show('todaysDollars');
    expect(screen.getByRole('heading', { name: 'Equity' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Home' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Car' })).not.toBeInTheDocument();
    expect(
      screen.getByText('The part of Home you own: its value minus what you still owe.'),
    ).toBeInTheDocument();
    expect(screen.getByText('$125,000 today, $307,749 by the end of 2053')).toBeInTheDocument();
    const table = screen.getByRole('table', { hidden: true });
    expect(within(table).getAllByRole('row', { hidden: true })).toHaveLength(30);
  });

  it('draws Equity as a line chart (AC-21)', () => {
    const { container } = show('todaysDollars');
    const line = container.querySelectorAll('.recharts-line-curve');
    expect(line).toHaveLength(1);
    expect(line[0]?.getAttribute('d')).toMatch(/^M/);
  });

  it('shows Nominal amounts', () => {
    show('nominal');
    expect(screen.getByText('$125,000 today, $685,285 by the end of 2053')).toBeInTheDocument();
  });

  it('shows negative Equity with its minus sign (EC-6)', () => {
    const { container } = show('todaysDollars', {
      ...sampleProfile,
      assets: sampleProfile.assets.map((asset) => ({ ...asset, marketValue: cents(1_000_000) })),
    });
    expect(screen.getByText(/^-\$190,000 today, /)).toBeInTheDocument();

    // In the chart too: the line starts below the zero line, and the axis has negative amounts.
    const zero = Number(
      container.querySelector('.recharts-reference-line-line')?.getAttribute('y1'),
    );
    const path = container.querySelector('.recharts-line-curve')?.getAttribute('d') ?? '';
    const start = Number(/^M[^,]+,(-?[\d.]+)/.exec(path)?.[1]);
    // SVG counts y downwards.
    expect(start).toBeGreaterThan(zero);
    const ticks = [...container.querySelectorAll('.recharts-cartesian-axis-tick-value')];
    expect(ticks.some((tick) => tick.textContent.startsWith('-$'))).toBe(true);
  });

  it('is left out without an Asset that has a linked Debt (EC-3)', () => {
    const { container } = show('todaysDollars', {
      ...sampleProfile,
      assets: sampleProfile.assets.filter(({ debtId }) => debtId === undefined),
    });
    expect(container).toBeEmptyDOMElement();
  });
});
