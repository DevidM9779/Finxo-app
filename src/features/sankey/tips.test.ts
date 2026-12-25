import { describe, expect, it } from 'vitest';

import { cents } from '@/engine/money';
import { graphOf, nodeIn } from '@/features/sankey/__fixtures__/goldenGraph';
import { minimumPaymentNote, nodeTip } from '@/features/sankey/tips';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';
import type { FinancialProfile } from '@/schemas/profile';
import type { RevolvingPaymentPlan } from '@/schemas/debt';

const [homeLoan, creditCard] = sampleProfile.debts;
if (!homeLoan || creditCard?.form !== 'revolving') {
  throw new Error('sampleProfile has a loan and a card');
}
const cardId = `debt:${sampleIds.creditCard}`;
const withCard = (change: Partial<typeof creditCard>): FinancialProfile => ({
  ...sampleProfile,
  debts: [homeLoan, { ...creditCard, ...change }],
});
const tipOf = (profile: FinancialProfile, id: string) =>
  nodeTip(nodeIn(graphOf(profile), id), profile);

describe('nodeTip (AC-20)', () => {
  it.each([
    [
      'gross-pay',
      'This is your pay before anything is taken out. Pre-tax deductions and taxes come out first.',
    ],
    [
      'other-income',
      'Enter this after tax. It goes straight into take-home pay, so the tax estimate leaves it out.',
    ],
    [
      'employer-match',
      'Your employer adds this on top of your pay. How much depends on what you contribute.',
    ],
    [
      'take-home-pay',
      "This is what's left of your pay after pre-tax deductions and taxes, plus any other income. Spending, debt payments and other savings come out of it.",
    ],
    [
      'tax:federal',
      'Federal income tax goes up in steps: each higher slice of income has its own rate. Pre-tax 401(k) contributions lower the income it applies to.',
    ],
    [
      'tax:socialSecurity',
      "This is a fixed share of your pay, up to a yearly limit. Pre-tax 401(k) contributions don't lower it.",
    ],
    [
      'tax:medicare',
      "This is a fixed share of your pay, with a little extra above a high income. Pre-tax 401(k) contributions don't lower it.",
    ],
    ['tax:state', 'Finxo uses one flat rate for your state. Real state rules can differ.'],
    ['expense:housing', 'Small monthly amounts add up: $100 a month is $1,200 a year.'],
    [
      'expense:benefit-premiums',
      'These come out before tax, so they can lower your take-home pay by less than they cost.',
    ],
    [cardId, "An estimated $100.00 of this payment is interest. It doesn't lower what you owe."],
    [
      `account:${sampleIds.hsa}`,
      'This goes in before income tax, so it can lower your take-home pay by less than you put in.',
    ],
    [`account:${sampleIds.rothIra}`, 'This comes out of your take-home pay, after tax.'],
    [
      'unallocated',
      "This money isn't assigned to anything yet. Some of it may be spending you haven't entered.",
    ],
  ])('explains %s', (id, tip) => {
    expect(tipOf(sampleProfile, id)).toBe(tip);
  });

  it('explains a Shortfall', () => {
    const node = { kind: 'shortfall', id: 'shortfall', amount: cents(1) } as const;
    const tip = nodeTip(node, sampleProfile);
    expect(tip).toBe(
      'More goes out than comes in. In real life, the gap usually comes from savings or new debt.',
    );
  });

  it('has its own Tip for a Debt without interest, and for one with nothing owed (EC-4)', () => {
    expect(tipOf(withCard({ aprBps: 0 }), cardId)).toBe(
      'This debt has no interest this month, so the whole payment lowers what you owe.',
    );
    expect(tipOf(withCard({ balance: cents(0) }), cardId)).toBe('Nothing is owed on this debt.');
  });

  it('never says "will" or "guaranteed"', () => {
    for (const node of graphOf(sampleProfile).nodes) {
      expect(nodeTip(node, sampleProfile)).not.toMatch(/\bwill\b|guaranteed/i);
    }
  });
});

describe('minimumPaymentNote (EC-5)', () => {
  const noteFor = (paymentPlan: RevolvingPaymentPlan) => {
    const profile = withCard({ paymentPlan });
    return minimumPaymentNote(nodeIn(graphOf(profile), cardId), profile);
  };

  it('says why a fixed payment below the MinimumPayment is not used', () => {
    expect(noteFor({ kind: 'fixed', monthlyPayment: cents(10_000) })).toBe(
      'The minimum on this card is an estimated $150.00, so the picture uses that instead of $100.00.',
    );
  });

  it('is missing in every other case', () => {
    expect(noteFor({ kind: 'fixed', monthlyPayment: cents(15_000) })).toBeNull();
    expect(noteFor({ kind: 'minimum' })).toBeNull();
    const graph = graphOf(sampleProfile);
    for (const id of ['gross-pay', `debt:${sampleIds.homeLoan}`]) {
      expect(minimumPaymentNote(nodeIn(graph, id), sampleProfile)).toBeNull();
    }
  });
});
