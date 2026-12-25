import { describe, expect, it } from 'vitest';

import { cents } from '@/engine/money';
import { goldenProfile, graphOf, nodeIn } from '@/features/sankey/__fixtures__/goldenGraph';
import { nodeBreakdown } from '@/features/sankey/nodeBreakdown';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';
import type { FinancialProfile } from '@/schemas/profile';

function breakdownOf(profile: FinancialProfile, id: string) {
  const graph = graphOf(profile);
  return nodeBreakdown(nodeIn(graph, id), graph, profile);
}
const sample = (id: string) => breakdownOf(sampleProfile, id);

describe('nodeBreakdown (AC-20)', () => {
  it.each([
    ['gross-pay', [{ label: 'You', amount: 800_000 }]],
    ['other-income', [{ label: 'Rental income', amount: 40_000 }]],
    ['employer-match', [{ label: '401(k)', amount: 24_000 }]],
    ['expense:housing', [{ label: 'Property tax and insurance', amount: 50_000 }]],
    ['expense:benefit-premiums', [{ label: 'You', amount: 5_000 }]],
    [
      'tax:federal',
      [
        { label: 'Each month', amount: 87_017 },
        { label: 'Based on', text: 'Estimate' },
        { label: 'Tax year', text: '2026' },
      ],
    ],
    [
      `debt:${sampleIds.homeLoan}`,
      [
        { label: 'Payment', amount: 119_910 },
        { label: 'Interest', amount: 100_000 },
        { label: 'Principal', amount: 19_910 },
        { label: 'Balance', amount: 20_000_000 },
        { label: 'APR', text: '6%' },
        { label: 'Remaining term', text: '360 months' },
      ],
    ],
    [
      `debt:${sampleIds.creditCard}`,
      [
        { label: 'Payment', amount: 15_000 },
        { label: 'Interest', amount: 10_000 },
        { label: 'Principal', amount: 5_000 },
        { label: 'Balance', amount: 500_000 },
        { label: 'APR', text: '24%' },
        { label: 'Minimum payment', amount: 15_000 },
      ],
    ],
    [
      `account:${sampleIds.account401k}`,
      [
        { label: 'Your contribution', amount: 50_000 },
        { label: 'Employer match', amount: 24_000 },
        { label: 'Balance', amount: 2_500_000 },
      ],
    ],
    [
      `account:${sampleIds.rothIra}`,
      [
        { label: 'Your contribution', amount: 10_000 },
        { label: 'Balance', amount: 500_000 },
      ],
    ],
    [
      'unallocated',
      [
        { label: 'Take-home pay', amount: 623_313 },
        { label: 'Expenses', amount: 155_000, sign: '−' },
        { label: 'Debt payments', amount: 134_910, sign: '−' },
        { label: 'Savings and investments', amount: 10_000, sign: '−' },
        { label: 'Based on', text: 'Estimated taxes' },
      ],
    ],
  ])('explains %s of sampleProfile', (id, rows) => {
    expect(sample(id)).toEqual([{ rows }]);
  });

  it('explains Take-home pay: what comes in, then where it goes', () => {
    expect(sample('take-home-pay')).toEqual([
      {
        rows: [
          { label: 'Gross pay', amount: 800_000 },
          { label: 'Pre-tax deductions', amount: 70_000, sign: '−' },
          { label: 'Estimated taxes', amount: 146_687, sign: '−' },
          { label: 'Other income', amount: 40_000, sign: '+' },
        ],
      },
      {
        heading: 'Where it goes',
        rows: [
          { label: 'Expenses', amount: 155_000 },
          { label: 'Debt payments', amount: 134_910 },
          { label: 'Savings and investments', amount: 10_000 },
          { label: 'Unallocated', amount: 323_403 },
        ],
      },
    ]);
  });

  it('shows the Shortfall instead of Unallocated when more goes out (F2)', () => {
    const profile = goldenProfile('F2');
    expect(breakdownOf(profile, 'take-home-pay')[1]?.rows).toEqual([
      { label: 'Expenses', amount: 450_000 },
      { label: 'Debt payments', amount: 0 },
      { label: 'Savings and investments', amount: 0 },
      { label: 'Shortfall', amount: 55_083 },
    ]);
    expect(breakdownOf(profile, 'shortfall')).toEqual([
      {
        rows: [
          { label: 'Take-home pay', amount: 394_917 },
          { label: 'Expenses', amount: 450_000, sign: '−' },
          { label: 'Debt payments', amount: 0, sign: '−' },
          { label: 'Savings and investments', amount: 0, sign: '−' },
          { label: 'Based on', text: 'Estimated taxes' },
        ],
      },
    ]);
  });

  it("marks a TaxOverride as the user's own amount, also at 0 (EC-7)", () => {
    const { assumptions } = sampleProfile;
    const profile = {
      ...sampleProfile,
      assumptions: { ...assumptions, taxOverrides: { medicare: cents(0) } },
    };
    expect(breakdownOf(profile, 'tax:medicare')[0]?.rows).toEqual([
      { label: 'Each month', amount: 0 },
      { label: 'Based on', text: 'Your own amount' },
      { label: 'Tax year', text: '2026' },
    ]);
  });

  it('lists every Earner, and no remaining term for a loan with a payment (F3)', () => {
    expect(breakdownOf(goldenProfile('F3'), 'gross-pay')[0]?.rows).toHaveLength(2);

    const [homeLoan] = sampleProfile.debts;
    if (homeLoan?.form !== 'amortized') {
      throw new Error('The first Debt of sampleProfile is a loan');
    }
    const terms = { kind: 'payment', monthlyPayment: cents(150_000) } as const;
    const profile = { ...sampleProfile, debts: [{ ...homeLoan, paymentTerms: terms }] };
    const labels = breakdownOf(profile, `debt:${homeLoan.id}`)[0]?.rows.map(({ label }) => label);
    expect(labels).toEqual(['Payment', 'Interest', 'Principal', 'Balance', 'APR']);
  });
});
