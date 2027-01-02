import { cents } from '@/engine/money';
import { addMonths } from '@/engine/startMonth/addMonths';
import type { DollarView } from '@/features/projections/chartPoints';
import { emptyAccountText, spareCashName } from '@/features/projections/projectionText';
import { formatCents, formatWholeDollars } from '@/lib/format';
import { formatMonth } from '@/lib/startMonth';
import type { Comparison, MonthlyEffect } from '@/schemas/comparison';
import type { FinancialProfile } from '@/schemas/profile';
import type { Projection } from '@/schemas/projection';

/** The sentences of the Comparison that depend on data (spec 008, "Copy"). */

const absolute = (amount: number) => formatCents(cents(Math.abs(amount)));

/** What the MonthlyEffect is, and how pre-tax contributions compare with Take-home pay. */
export function monthlyEffectText(
  { leftOver, takeHomePay, preTaxContributions }: MonthlyEffect,
  startMonth: string,
): string[] {
  const dollarsOf = `in ${formatMonth(startMonth)} dollars.`;
  const lines = [
    leftOver === 0
      ? `Once every change has started, about the same amount is left over, ${dollarsOf}`
      : `Once every change has started, an estimated ${absolute(leftOver)} a month ${leftOver < 0 ? 'less' : 'more'} is left over, ${dollarsOf}`,
  ];
  if (preTaxContributions !== 0) {
    const isMore = preTaxContributions > 0;
    const falls = takeHomePay === 0 ? isMore : takeHomePay < 0;
    lines.push(
      `${absolute(preTaxContributions)} a month ${isMore ? 'more' : 'less'} goes in before tax, and take-home pay ${falls ? 'falls' : 'rises'} by an estimated ${absolute(takeHomePay)}.`,
    );
  }
  return lines;
}

/** The first month with negative SpareCash, and what the estimate does about it. */
export function shortfallText(
  { firstShortfall, scenario }: Pick<Comparison, 'firstShortfall' | 'scenario'>,
  profile: FinancialProfile,
): string[] {
  const { baseline, scenario: first } = firstShortfall;
  if (first === null) {
    return [];
  }
  const also =
    baseline !== null && baseline <= first ? ' This also happens without your changes.' : '';
  const empty = emptyAccountText(profile, scenario);
  return [
    `In ${formatMonth(addMonths(profile.startMonth, first))}, more goes out than comes in with these changes. This estimate takes the difference from ${spareCashName(profile, scenario)}.${also}`,
    ...(empty ? [empty] : []),
  ];
}

const plural = (count: number, unit: string) => `${String(count)} ${unit}${count === 1 ? '' : 's'}`;

/** "9 years", "1 year and 7 months" or "1 month". */
export function duration(periods: number): string {
  const years = Math.floor(periods / 12);
  const months = periods % 12;
  return [years > 0 && plural(years, 'year'), months > 0 && plural(months, 'month')]
    .filter(Boolean)
    .join(' and ');
}

type Payoff = Pick<Projection['debts'][number], 'periodsToPayoff' | 'totalInterest'>;

/** How much sooner a Debt is paid off with the changes, and how much less it costs. */
export function debtDifferenceText(baseline: Payoff, scenario: Payoff, view: DollarView): string[] {
  const before = baseline.periodsToPayoff;
  const after = scenario.periodsToPayoff;
  const lines: string[] = [];
  if (before === null && after !== null) {
    lines.push('Paid off within 50 years only with the extra payment');
  } else if (before !== null && after !== null && after < before) {
    lines.push(`${duration(before - after)} sooner`);
  }
  const saved = baseline.totalInterest[view] - scenario.totalInterest[view];
  if (saved > 0) {
    lines.push(`An estimated ${formatWholeDollars(cents(saved))} less interest`);
  }
  return lines.length > 0 ? lines : ['No change'];
}
