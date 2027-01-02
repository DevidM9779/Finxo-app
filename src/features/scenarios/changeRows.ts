import { simulateDebt } from '@/engine/loans/simulateDebt';
import { toDebtInput } from '@/engine/profileInputs';
import { extraPaymentsOf } from '@/engine/scenario/timeline';
import { addMonths } from '@/engine/startMonth/addMonths';
import { TOO_LARGE_TEXT } from '@/features/projections/projectionText';
import { formatCents } from '@/lib/format';
import { formatMonth } from '@/lib/startMonth';
import { MAX_HORIZON_PERIODS } from '@/schemas/period';
import type { FinancialProfile } from '@/schemas/profile';
import type { Change } from '@/schemas/scenario';

/** One Change as the list shows it. */
export interface ChangeRow {
  id: string;
  /** The name of the Debt, Expense or Account. */
  name: string;
  detail: string;
  /** Why the Change may not do what the user expects (EC-4, EC-5). */
  note: string | null;
}

const NO_EFFECT = 'This debt is paid off by then, so this has no effect.';
const AFTER_END = 'This starts after the end of the comparison.';

function startOf(change: Change): number {
  if (change.kind !== 'extra-payment') {
    return change.fromPeriod;
  }
  const extra = change.extraPayment;
  return extra.kind === 'lump-sum' ? extra.atPeriod : extra.fromPeriod;
}

/** Why an ExtraPayment that starts in `period` may not do what the user expects, if at all. */
function extraPaymentNote(
  profile: FinancialProfile,
  debtId: string,
  period: number,
): string | null {
  const debt = profile.debts.find(({ id }) => id === debtId);
  if (!debt) {
    return null;
  }
  const extras = extraPaymentsOf(profile.scenarios[0]?.changes ?? [], debtId);
  try {
    const { periodsToPayoff } = simulateDebt(toDebtInput(debt, MAX_HORIZON_PERIODS, extras));
    // Nothing is left to pay by then (EC-4).
    return periodsToPayoff !== null && period >= periodsToPayoff ? NO_EFFECT : null;
  } catch (error) {
    // The list has to stay, so that the Change can be edited or removed (EC-21).
    if (error instanceof RangeError) {
      return TOO_LARGE_TEXT;
    }
    throw error;
  }
}

function describe(profile: FinancialProfile, change: Change): { name: string; detail: string } {
  const month = (period: number) => formatMonth(addMonths(profile.startMonth, period));
  if (change.kind === 'extra-payment') {
    const extra = change.extraPayment;
    const name = profile.debts.find(({ id }) => id === change.debtId)?.name ?? '';
    const amount = formatCents(extra.amount);
    if (extra.kind === 'lump-sum') {
      return { name, detail: `${amount} extra once, in ${month(extra.atPeriod)}` };
    }
    const until = extra.untilPeriod === undefined ? '' : ` until ${month(extra.untilPeriod)}`;
    return { name, detail: `${amount} extra a month, from ${month(extra.fromPeriod)}${until}` };
  }
  const item =
    change.kind === 'expense-amount'
      ? profile.expenses.find(({ id }) => id === change.expenseId)
      : profile.accounts.find(({ id }) => id === change.accountId);
  const current = item && ('monthlyAmount' in item ? item.monthlyAmount : item.monthlyContribution);
  const next = change.kind === 'expense-amount' ? change.monthlyAmount : change.monthlyContribution;
  const before = current === undefined ? '' : `${formatCents(current)} → `;
  return {
    name: item?.name ?? '',
    detail: `${before}${formatCents(next)} a month, from ${month(change.fromPeriod)}`,
  };
}

/**
 * The Changes of the Scenario, in the order they were added. `horizonPeriods` is how far the
 * Comparison goes, or `undefined` while there is none.
 */
export function changeRows(
  profile: FinancialProfile,
  horizonPeriods: number | undefined,
): ChangeRow[] {
  return (profile.scenarios[0]?.changes ?? []).map((change) => {
    const start = startOf(change);
    const note =
      change.kind === 'extra-payment' ? extraPaymentNote(profile, change.debtId, start) : null;
    const isAfterEnd = horizonPeriods !== undefined && start >= horizonPeriods;
    return {
      id: change.id,
      ...describe(profile, change),
      note: note ?? (isAfterEnd ? AFTER_END : null),
    };
  });
}
