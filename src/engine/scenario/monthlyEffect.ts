import { addCents, cents, subtractCents, type Cents } from '@/engine/money';
import type { MonthlyEffect } from '@/schemas/comparison';
import type { DebtSchedule } from '@/schemas/debt';
import type { FinancialProfile } from '@/schemas/profile';
import type { Change } from '@/schemas/scenario';
import type { TaxYearTable } from '@/schemas/tax';

import { monthlyAmounts } from './spareCash';
import { segmentAt, timeline } from './timeline';

const sumOf = (amounts: readonly Cents[]): Cents => amounts.reduce(addCents, cents(0));

/** The Period from which a Change applies, or `null` for a one-time ExtraPayment. */
function startOf(change: Change): number | null {
  if (change.kind !== 'extra-payment') {
    return change.fromPeriod;
  }
  return change.extraPayment.kind === 'recurring' ? change.extraPayment.fromPeriod : null;
}

/** The monthly ExtraPayments in force in `period` on Debts that aren't paid off by then. */
function extraPaymentsAt(
  period: number,
  profile: FinancialProfile,
  changes: readonly Change[],
  schedules: readonly DebtSchedule[],
): Cents {
  return sumOf(
    changes.flatMap((change) => {
      if (change.kind !== 'extra-payment' || change.extraPayment.kind !== 'recurring') {
        return [];
      }
      const { fromPeriod, untilPeriod, amount } = change.extraPayment;
      const inForce = fromPeriod <= period && (untilPeriod === undefined || period <= untilPeriod);
      const debtIndex = profile.debts.findIndex(({ id }) => id === change.debtId);
      const stillOwed = schedules[debtIndex]?.rows[period] !== undefined;
      return inForce && stillOwed ? [amount] : [];
    }),
  );
}

/**
 * The MonthlyEffect (AC-7): the change in Take-home pay, minus the changes in after-tax
 * contributions and Expenses, minus the monthly ExtraPayments still being paid. It is taken at the
 * last start of a Change, in the Start month's dollars, and nothing is rounded. `null` without
 * Changes, or with only lump sums. `schedules` holds every Debt's DebtSchedule in the Scenario.
 */
export function monthlyEffect(
  profile: FinancialProfile,
  changes: readonly Change[],
  table: TaxYearTable,
  schedules: readonly DebtSchedule[],
): MonthlyEffect | null {
  const starts = changes.flatMap((change) => startOf(change) ?? []);
  if (starts.length === 0) {
    return null;
  }
  const period = Math.max(...starts);
  const before = monthlyAmounts({ fromPeriod: 0, profile }, table);
  const after = monthlyAmounts(segmentAt(timeline(profile, changes), period), table);

  const takeHomePay = subtractCents(after.takeHomePay, before.takeHomePay);
  const afterTax = subtractCents(
    sumOf(after.afterTaxContributions),
    sumOf(before.afterTaxContributions),
  );
  const contributions = subtractCents(sumOf(after.contributions), sumOf(before.contributions));
  const expenses = subtractCents(after.expenses, before.expenses);
  return {
    period,
    leftOver: subtractCents(
      subtractCents(subtractCents(takeHomePay, afterTax), expenses),
      extraPaymentsAt(period, profile, changes, schedules),
    ),
    takeHomePay,
    preTaxContributions: subtractCents(contributions, afterTax),
  };
}
