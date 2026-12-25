import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { cents, type Cents } from '@/engine/money';
import { graphOf, nodeIn } from '@/features/sankey/__fixtures__/goldenGraph';
import { editableAmounts } from '@/features/sankey/editableAmounts';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import type { FinancialProfile } from '@/schemas/profile';

const [homeLoan, creditCard] = sampleProfile.debts;
if (homeLoan?.form !== 'amortized' || creditCard?.form !== 'revolving') {
  throw new Error('sampleProfile has a loan and a card');
}

const fieldsOf = (profile: FinancialProfile, nodeId: string) =>
  editableAmounts(nodeIn(graphOf(profile), nodeId), profile);
const shown = (profile: FinancialProfile, nodeId: string) =>
  fieldsOf(profile, nodeId).map(({ id, label, amount }) => ({ id, label, amount }));

/** `sampleProfile` with both Debts paid a fixed amount. */
const withPayments: FinancialProfile = {
  ...sampleProfile,
  debts: [
    { ...homeLoan, paymentTerms: { kind: 'payment', monthlyPayment: cents(150_000) } },
    { ...creditCard, paymentPlan: { kind: 'fixed', monthlyPayment: cents(20_000) } },
  ],
};

/** The leaves in which two values differ, as "path: new value". */
function changes(before: unknown, after: unknown, path = ''): string[] {
  if (typeof before !== 'object' || typeof after !== 'object' || !before || !after) {
    return Object.is(before, after) ? [] : [`${path}: ${JSON.stringify(after)}`];
  }
  const [a, b] = [new Map(Object.entries(before)), new Map(Object.entries(after))];
  return [...new Set([...a.keys(), ...b.keys()])].flatMap((key) =>
    changes(a.get(key), b.get(key), `${path}/${key}`),
  );
}

describe('editableAmounts (AC-21)', () => {
  it.each([
    ['gross-pay', { id: sampleIds.you, label: 'You', amount: 800_000 }],
    ['other-income', { id: sampleIds.rentalIncome, label: 'Rental income', amount: 40_000 }],
    ['expense:benefit-premiums', { id: sampleIds.you, label: 'You', amount: 5_000 }],
    [
      'expense:housing',
      { id: sampleIds.housing, label: 'Property tax and insurance', amount: 50_000 },
    ],
    ['expense:groceries', { id: sampleIds.groceries, label: 'Groceries', amount: 60_000 }],
    ['expense:dining', { id: sampleIds.diningOut, label: 'Dining out', amount: 45_000 }],
    [
      `account:${sampleIds.account401k}`,
      { id: sampleIds.account401k, label: 'Your contribution', amount: 50_000 },
    ],
    [`account:${sampleIds.hsa}`, { id: sampleIds.hsa, label: 'Your contribution', amount: 15_000 }],
    [
      `account:${sampleIds.rothIra}`,
      { id: sampleIds.rothIra, label: 'Your contribution', amount: 10_000 },
    ],
  ])('lists the amount behind %s', (nodeId, field) => {
    expect(shown(sampleProfile, nodeId)).toEqual([field]);
  });

  it('has nothing to edit for the sheets without fields (AC-24) and for taxes', () => {
    for (const nodeId of [
      'take-home-pay',
      'employer-match',
      'unallocated',
      `debt:${sampleIds.homeLoan}`,
      `debt:${sampleIds.creditCard}`,
      'tax:federal',
    ]) {
      expect(shown(sampleProfile, nodeId)).toEqual([]);
    }
    const shortfall = { kind: 'shortfall', id: 'shortfall', amount: cents(1) } as const;
    expect(editableAmounts(shortfall, sampleProfile)).toEqual([]);
  });

  it('lists the payment of a loan with a payment and of a card with a fixed plan', () => {
    expect(shown(withPayments, `debt:${sampleIds.homeLoan}`)).toEqual([
      { id: sampleIds.homeLoan, label: 'Monthly payment', amount: 150_000 },
    ]);
    // The user's own amount, also when the MinimumPayment flows instead.
    expect(shown(withPayments, `debt:${sampleIds.creditCard}`)).toEqual([
      { id: sampleIds.creditCard, label: 'Monthly payment', amount: 20_000 },
    ]);
  });

  it('lists every Expense of a category', () => {
    const second = {
      id: testId(50),
      name: 'Takeaway',
      category: 'dining' as const,
      monthlyAmount: cents(0),
    };
    const profile = { ...sampleProfile, expenses: [...sampleProfile.expenses, second] };
    expect(shown(profile, 'expense:dining').map(({ label }) => label)).toEqual([
      'Dining out',
      'Takeaway',
    ]);
  });

  it('changes nothing when the item no longer exists (EC-14)', () => {
    const empty: FinancialProfile = {
      ...withPayments,
      earners: withPayments.earners.map((earner) => ({ ...earner, id: testId(60) })),
      otherIncomes: [],
      expenses: [],
      debts: [],
      accounts: [],
    };
    const fields = graphOf(withPayments).nodes.flatMap((node) =>
      editableAmounts(node, withPayments),
    );
    // Everything but the taxes: 1 pay, 1 other income, 1 premium, 3 expenses, 3 accounts, 2 debts.
    expect(fields).toHaveLength(11);
    for (const { apply } of fields) {
      expect(apply(empty, cents(1))).toEqual(empty);
    }
  });

  it('leaves a Debt alone when it is no longer paid a fixed amount', () => {
    for (const nodeId of [`debt:${sampleIds.homeLoan}`, `debt:${sampleIds.creditCard}`]) {
      const [field] = fieldsOf(withPayments, nodeId);
      expect(field?.apply(sampleProfile, cents(1))).toEqual(sampleProfile);
    }
  });

  it('changes exactly the edited amount (property)', () => {
    fc.assert(
      fc.property(
        profileArbitrary(),
        fc.integer({ min: 0, max: 1_000_000_000 }).map((amount): Cents => cents(amount)),
        (profile, newAmount) => {
          for (const node of graphOf(profile).nodes) {
            for (const { amount, apply } of editableAmounts(node, profile)) {
              expect(apply(profile, amount)).toEqual(profile);
              const changed = changes(profile, apply(profile, newAmount));
              if (newAmount === amount) {
                expect(changed).toEqual([]);
              } else {
                expect(changed).toHaveLength(1);
                expect(changed[0]).toMatch(
                  new RegExp(
                    `/(grossMonthlyIncome|benefitPremiums|monthlyAmount|monthlyContribution|monthlyPayment): ${String(newAmount)}$`,
                  ),
                );
              }
            }
          }
        },
      ),
    );
  });
});
