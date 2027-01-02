import { addCents } from '@/engine/money';
import { addMonths } from '@/engine/startMonth/addMonths';
import type { DollarView } from '@/features/projections/chartPoints';
import { formatCents } from '@/lib/format';
import { bpsToPercentString } from '@/lib/percent';
import { formatMonth } from '@/lib/startMonth';
import type { Debt } from '@/schemas/debt';
import type { DebtPlan } from '@/schemas/debtInsight';

/** The sentences of "What this debt costs" that depend on data (spec 008, "Copy"). */

/**
 * What the first regular payment is made of, and from when more of each payment goes to principal
 * than to interest in the plan `shown`. The first amounts are those of the loan papers, in Nominal.
 */
export function debtLines(current: DebtPlan, shown: DebtPlan, startMonth: string): string[] {
  const first = current.rows.nominal[0];
  if (!first) {
    return [];
  }
  const payment = formatCents(addCents(first.interest, first.principal));
  if (first.interest === 0) {
    return [`The whole first payment of ${payment} lowers what you owe.`];
  }
  const from = shown.mostlyPrincipalFrom;
  return [
    `Of the first payment of ${payment}, an estimated ${formatCents(first.interest)} is interest.`,
    ...(from === null
      ? []
      : [
          `From ${formatMonth(addMonths(startMonth, from))} on, more of each payment goes to what you owe than to interest.`,
        ]),
  ];
}

/** The Assumptions behind the figures of one Debt (AC-29). */
export function debtAssumptions(
  form: Debt['form'],
  inflationBps: number,
  view: DollarView,
): string[] {
  return [
    'Interest is added monthly, and the APR stays the same.',
    ...(form === 'revolving'
      ? ["The minimum payment is that month's interest plus 1% of the balance, at least $25."]
      : []),
    ...(view === 'todaysDollars'
      ? [`Prices rise ${bpsToPercentString(inflationBps)}% a year.`]
      : []),
  ];
}
