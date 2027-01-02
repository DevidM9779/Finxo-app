import type { ExtraPayment } from '@/schemas/debt';
import type { FinancialProfile } from '@/schemas/profile';
import type { Change } from '@/schemas/scenario';

/** The FinancialProfile with the amounts in force from one Period on (spec 008, ADR 0024). */
export interface TimelineSegment {
  fromPeriod: number;
  profile: FinancialProfile;
}

type ExpenseChange = Extract<Change, { kind: 'expense-amount' }>;
type ContributionChange = Extract<Change, { kind: 'contribution-amount' }>;

/** Of the Changes to one amount, the latest that has started by `period`. */
function latest<T extends { fromPeriod: number }>(
  changes: readonly T[],
  period: number,
): T | undefined {
  return changes.reduce<T | undefined>(
    (found, change) =>
      change.fromPeriod <= period && (!found || change.fromPeriod > found.fromPeriod)
        ? change
        : found,
    undefined,
  );
}

/**
 * Splits a Projection into segments with fixed amounts: one from Period 0, and one from each Period
 * in which an Expense or a contribution changes. Amounts stay in the Start month's dollars.
 * ExtraPayments aren't here: they go to the debt engine. `changes` must be those of a parsed
 * Scenario, so no two set the same amount from the same Period. Nothing is mutated.
 */
export function timeline(profile: FinancialProfile, changes: readonly Change[]): TimelineSegment[] {
  const expenseChanges = changes.filter(
    (change): change is ExpenseChange => change.kind === 'expense-amount',
  );
  const contributionChanges = changes.filter(
    (change): change is ContributionChange => change.kind === 'contribution-amount',
  );
  const starts = new Set([
    0,
    ...[...expenseChanges, ...contributionChanges].map(({ fromPeriod }) => fromPeriod),
  ]);

  return [...starts]
    .toSorted((a, b) => a - b)
    .map((fromPeriod) => ({
      fromPeriod,
      profile: {
        ...profile,
        expenses: profile.expenses.map((expense) => {
          const change = latest(
            expenseChanges.filter(({ expenseId }) => expenseId === expense.id),
            fromPeriod,
          );
          return change ? { ...expense, monthlyAmount: change.monthlyAmount } : expense;
        }),
        accounts: profile.accounts.map((account) => {
          const change = latest(
            contributionChanges.filter(({ accountId }) => accountId === account.id),
            fromPeriod,
          );
          return change ? { ...account, monthlyContribution: change.monthlyContribution } : account;
        }),
      },
    }));
}

/** The segment in force in `period`. `segments` comes from `timeline`, so it starts at 0. */
export function segmentAt<Segment extends { fromPeriod: number }>(
  segments: readonly Segment[],
  period: number,
): Segment {
  const segment = segments.findLast(({ fromPeriod }) => fromPeriod <= period);
  if (!segment) {
    throw new RangeError('No segment covers this Period.');
  }
  return segment;
}

/** The ExtraPayments that a Scenario adds to one Debt. */
export function extraPaymentsOf(changes: readonly Change[], debtId: string): ExtraPayment[] {
  return changes.flatMap((change) =>
    change.kind === 'extra-payment' && change.debtId === debtId ? [change.extraPayment] : [],
  );
}
