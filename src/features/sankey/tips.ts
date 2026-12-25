import { formatCents } from '@/lib/format';
import type { FlowNode } from '@/schemas/flowGraph';
import type { FinancialProfile } from '@/schemas/profile';
import type { TaxComponent } from '@/schemas/tax';

/** The Tips of the bottom sheet (spec 005). They explain, and never tell the user what to do. */

const INCOME_TIPS = {
  'gross-pay':
    'This is your pay before anything is taken out. Pre-tax deductions and taxes come out first.',
  'other-income':
    'Enter this after tax. It goes straight into take-home pay, so the tax estimate leaves it out.',
  'employer-match':
    'Your employer adds this on top of your pay. How much depends on what you contribute.',
};

const TAX_TIPS: Record<TaxComponent, string> = {
  federal:
    'Federal income tax goes up in steps: each higher slice of income has its own rate. Pre-tax 401(k) contributions lower the income it applies to.',
  socialSecurity:
    "This is a fixed share of your pay, up to a yearly limit. Pre-tax 401(k) contributions don't lower it.",
  medicare:
    "This is a fixed share of your pay, with a little extra above a high income. Pre-tax 401(k) contributions don't lower it.",
  state: 'Finxo uses one flat rate for your state. Real state rules can differ.',
};

/** The one Tip that belongs to a Node. */
export function nodeTip(node: FlowNode, { debts }: FinancialProfile): string {
  switch (node.kind) {
    case 'income':
      return INCOME_TIPS[node.id];
    case 'pool':
      return "This is what's left of your pay after pre-tax deductions and taxes, plus any other income. Spending, debt payments and other savings come out of it.";
    case 'tax':
      return TAX_TIPS[node.component];
    case 'expense':
      return node.group === 'benefit-premiums'
        ? 'These come out before tax, so they can lower your take-home pay by less than they cost.'
        : 'Small monthly amounts add up: $100 a month is $1,200 a year.';
    case 'debt':
      if (debts.find(({ id }) => id === node.debtId)?.balance === 0) {
        return 'Nothing is owed on this debt.';
      }
      return node.interest === 0
        ? 'This debt has no interest this month, so the whole payment lowers what you owe.'
        : `An estimated ${formatCents(node.interest)} of this payment is interest. It doesn't lower what you owe.`;
    case 'account':
      return node.preTax
        ? 'This goes in before income tax, so it can lower your take-home pay by less than you put in.'
        : 'This comes out of your take-home pay, after tax.';
    case 'unallocated':
      return "This money isn't assigned to anything yet. Some of it may be spending you haven't entered.";
    case 'shortfall':
      return 'More goes out than comes in. In real life, the gap usually comes from savings or new debt.';
  }
}

/** Why a card's fixed payment isn't the amount that flows: it is below the MinimumPayment (EC-5). */
export function minimumPaymentNote(node: FlowNode, { debts }: FinancialProfile): string | null {
  if (node.kind !== 'debt' || node.minimumPayment === undefined) {
    return null;
  }
  const debt = debts.find(({ id }) => id === node.debtId);
  if (debt?.form !== 'revolving' || debt.paymentPlan.kind !== 'fixed') {
    return null;
  }
  const { monthlyPayment } = debt.paymentPlan;
  return monthlyPayment < node.minimumPayment
    ? `The minimum on this card is an estimated ${formatCents(node.minimumPayment)}, so the picture uses that instead of ${formatCents(monthlyPayment)}.`
    : null;
}
