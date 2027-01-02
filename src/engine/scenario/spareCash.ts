import { growthIndex } from '@/engine/growth/growthIndex';
import { addCents, cents, roundCents, subtractCents, type Cents } from '@/engine/money';
import { toTaxInput } from '@/engine/profileInputs';
import { estimateTaxes } from '@/engine/tax/estimateTaxes';
import type { DebtSchedule } from '@/schemas/debt';
import type { FinancialProfile } from '@/schemas/profile';
import { preTaxKind } from '@/schemas/profileItems';
import type { Change } from '@/schemas/scenario';
import type { TaxYearTable } from '@/schemas/tax';

import { segmentAt, timeline, type TimelineSegment } from './timeline';

const sumOf = (amounts: readonly Cents[]): Cents => amounts.reduce(addCents, cents(0));

/** What one segment of the timeline brings in and takes out, in the Start month's dollars. */
export function monthlyAmounts({ fromPeriod, profile }: TimelineSegment, table: TaxYearTable) {
  return {
    fromPeriod,
    takeHomePay: estimateTaxes(toTaxInput(profile), table).takeHomePay,
    expenses: sumOf(profile.expenses.map(({ monthlyAmount }) => monthlyAmount)),
    contributions: profile.accounts.map(({ monthlyContribution }) => monthlyContribution),
    afterTaxContributions: profile.accounts
      .filter((account) => preTaxKind(account) === null)
      .map(({ monthlyContribution }) => monthlyContribution),
  };
}

/**
 * SpareCash in every Period, in Nominal Cents (spec 007, ADR 0023). It may be negative.
 * `profile` and `changes` must already be parsed, and `schedules` holds the DebtSchedule of every
 * Debt, with the Scenario's ExtraPayments already in it.
 *
 * Take-home pay from Earners and contributions rise with ContributionGrowth, so taxes stay the same
 * share of pay. OtherIncomes and Expenses rise with inflation. Debt payments are those of the
 * DebtSchedules, fixed in Nominal. PreTaxDeductions are already inside Take-home pay.
 *
 * Expense and contribution `changes` apply from their Period on, and taxes are estimated again for
 * every segment (ADR 0024).
 */
export function spareCash(
  profile: FinancialProfile,
  table: TaxYearTable,
  schedules: readonly DebtSchedule[],
  horizonPeriods: number,
  changes: readonly Change[] = [],
): Cents[] {
  const { inflationBps, contributionGrowthBps = inflationBps } = profile.assumptions;
  const otherIncome = sumOf(profile.otherIncomes.map(({ monthlyAmount }) => monthlyAmount));
  const segments = timeline(profile, changes).map((segment) => monthlyAmounts(segment, table));

  return Array.from({ length: horizonPeriods }, (_, period) => {
    const { takeHomePay, expenses, afterTaxContributions } = segmentAt(segments, period);
    const pay = growthIndex(contributionGrowthBps, period);
    const prices = growthIndex(inflationBps, period);
    const comesIn = addCents(roundCents(takeHomePay * pay), roundCents(otherIncome * prices));
    const goesOut = sumOf([
      roundCents(expenses * prices),
      // A paid-off Debt has no row, so its payment becomes SpareCash.
      ...schedules.map(({ rows }) => rows[period]?.payment ?? cents(0)),
      ...afterTaxContributions.map((contribution) => roundCents(contribution * pay)),
    ]);
    return subtractCents(comesIn, goesOut);
  });
}
