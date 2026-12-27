import { growthIndex } from '@/engine/growth/growthIndex';
import { addCents, cents, roundCents, subtractCents, type Cents } from '@/engine/money';
import { toTaxInput } from '@/engine/profileInputs';
import { estimateTaxes } from '@/engine/tax/estimateTaxes';
import type { DebtSchedule } from '@/schemas/debt';
import type { FinancialProfile } from '@/schemas/profile';
import { preTaxKind } from '@/schemas/profileItems';
import type { TaxYearTable } from '@/schemas/tax';

const sumOf = (amounts: readonly Cents[]): Cents => amounts.reduce(addCents, cents(0));

/**
 * SpareCash in every Period, in Nominal Cents (spec 007, ADR 0023). It may be negative.
 * `profile` must already be parsed, and `schedules` holds the DebtSchedule of every Debt.
 *
 * Take-home pay from Earners and contributions rise with ContributionGrowth, so taxes stay the same
 * share of pay. OtherIncomes and Expenses rise with inflation. Debt payments are those of the
 * DebtSchedules, fixed in Nominal. PreTaxDeductions are already inside Take-home pay.
 */
export function spareCash(
  profile: FinancialProfile,
  table: TaxYearTable,
  schedules: readonly DebtSchedule[],
  horizonPeriods: number,
): Cents[] {
  const { inflationBps, contributionGrowthBps = inflationBps } = profile.assumptions;
  const { takeHomePay } = estimateTaxes(toTaxInput(profile), table);
  const otherIncome = sumOf(profile.otherIncomes.map(({ monthlyAmount }) => monthlyAmount));
  const expenses = sumOf(profile.expenses.map(({ monthlyAmount }) => monthlyAmount));
  const afterTaxContributions = profile.accounts
    .filter((account) => preTaxKind(account) === null)
    .map(({ monthlyContribution }) => monthlyContribution);

  return Array.from({ length: horizonPeriods }, (_, period) => {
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
