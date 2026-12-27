import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { AssumptionsSection } from '@/features/projections/AssumptionsSection';
import { useProjectionStore } from '@/features/projections/projectionStore';
import { sampleProfile } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema } from '@/schemas/profile';

beforeEach(() => {
  useProjectionStore.setState(useProjectionStore.getInitialState());
});

const items = () => screen.getAllByRole('listitem').map((item) => item.textContent);

describe('AssumptionsSection (AC-25)', () => {
  it('lists every Assumption and the data sources', () => {
    render(<AssumptionsSection profile={sampleProfile} horizonPeriods={325} />);
    expect(screen.getByRole('heading', { name: 'Assumptions' })).toBeInTheDocument();
    expect(items()).toEqual([
      'Until the end of 2053, the year you turn 67',
      'Prices rise 3% a year',
      'Pay and contributions rise 3% a year, the same as inflation',
      'Taxes stay the same share of pay as today (2026 rules). If pay grows faster than inflation, real taxes could be higher.',
      "Expenses and other income rise with inflation. Debt payments don't.",
      'Spare cash, and payments freed up when a debt is paid off, go to Cash savings (simulated)',
      "Homes, cars and other assets keep today's value after inflation. Real values can rise, and cars usually lose value.",
      'Social Security is left out. Any benefit would come on top of this estimate.',
      'Fund fees, taxes on growth and withdrawals, and yearly IRS limits are left out.',
      '1,000 simulated markets, built from blocks of 5 years in a row',
    ]);
    expect(
      screen.getByText(
        'Returns: Aswath Damodaran, NYU Stern. Prices: U.S. Bureau of Labor Statistics, CPI-U.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows the stored values', () => {
    const profile = FinancialProfileSchema.parse({
      ...sampleProfile,
      assumptions: {
        ...sampleProfile.assumptions,
        inflationBps: 250,
        contributionGrowthBps: 400,
        runs: 500,
        blockYears: 1,
      },
    });
    render(<AssumptionsSection profile={profile} horizonPeriods={325} />);
    expect(items()).toEqual(
      expect.arrayContaining([
        'Prices rise 2.5% a year',
        'Pay and contributions rise 4% a year',
        '500 simulated markets, built from blocks of 1 year in a row',
      ]),
    );
  });

  it('opens the sheet with "Change"', async () => {
    render(<AssumptionsSection profile={sampleProfile} horizonPeriods={325} />);
    await userEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(useProjectionStore.getState().assumptionsOpen).toBe(true);
  });
});
