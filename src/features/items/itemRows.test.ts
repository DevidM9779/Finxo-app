import { describe, expect, it } from 'vitest';

import { cents } from '@/engine/money';
import { itemRows } from '@/features/items/itemRows';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';

describe('itemRows (AC-2)', () => {
  it.each([
    [
      'earners',
      [
        {
          id: sampleIds.you,
          name: 'You',
          detail: 'Gross pay',
          amount: '$8,000.00',
          isMonthly: true,
        },
      ],
    ],
    [
      'otherIncomes',
      [
        {
          id: sampleIds.rentalIncome,
          name: 'Rental income',
          detail: 'After tax',
          amount: '$400.00',
          isMonthly: true,
        },
      ],
    ],
    [
      'expenses',
      [
        {
          id: sampleIds.housing,
          name: 'Property tax and insurance',
          detail: 'Housing',
          amount: '$500.00',
          isMonthly: true,
        },
        {
          id: sampleIds.groceries,
          name: 'Groceries',
          detail: 'Groceries',
          amount: '$600.00',
          isMonthly: true,
        },
        {
          id: sampleIds.diningOut,
          name: 'Dining out',
          detail: 'Dining',
          amount: '$450.00',
          isMonthly: true,
        },
      ],
    ],
    [
      'debts',
      [
        {
          id: sampleIds.homeLoan,
          name: 'Home loan',
          detail: 'Mortgage · 6% APR',
          amount: '$200,000.00',
          isMonthly: false,
        },
        {
          id: sampleIds.creditCard,
          name: 'Credit card',
          detail: 'Credit card · 24% APR',
          amount: '$5,000.00',
          isMonthly: false,
        },
      ],
    ],
    [
      'accounts',
      [
        {
          id: sampleIds.account401k,
          name: '401(k)',
          detail: '401(k) · $500.00 a month',
          amount: '$25,000.00',
          isMonthly: false,
        },
        {
          id: sampleIds.hsa,
          name: 'HSA',
          detail: 'HSA · $150.00 a month',
          amount: '$3,000.00',
          isMonthly: false,
        },
        {
          id: sampleIds.rothIra,
          name: 'Roth IRA',
          detail: 'Roth IRA · $100.00 a month',
          amount: '$5,000.00',
          isMonthly: false,
        },
      ],
    ],
    [
      'assets',
      [
        {
          id: sampleIds.home,
          name: 'Home',
          detail: 'Equity $125,000.00',
          amount: '$325,000.00',
          isMonthly: false,
        },
        {
          id: sampleIds.car,
          name: 'Car',
          detail: null,
          amount: '$18,000.00',
          isMonthly: false,
        },
      ],
    ],
  ] as const)('writes the %s of sampleProfile, in stored order', (list, rows) => {
    expect(itemRows(sampleProfile, list)).toEqual(rows);
  });

  it('writes negative Equity (EC-17)', () => {
    const [home] = sampleProfile.assets;
    const profile = {
      ...sampleProfile,
      assets: home ? [{ ...home, marketValue: cents(19_300_000) }] : [],
    };
    expect(itemRows(profile, 'assets')[0]?.detail).toBe('Equity -$7,000.00');
  });
});
