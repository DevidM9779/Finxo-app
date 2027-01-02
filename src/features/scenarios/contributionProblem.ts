import {
  findExcessContributions,
  type ExcessContribution,
} from '@/engine/scenario/findExcessContributions';
import { addMonths } from '@/engine/startMonth/addMonths';
import { TOO_LARGE_TEXT } from '@/features/projections/projectionText';
import { formatCents } from '@/lib/format';
import { formatMonth } from '@/lib/startMonth';
import type { FinancialProfile } from '@/schemas/profile';

/** The sentences for contributions above gross pay (spec 008, AC-9 and AC-10). */

/** `null` when the contributions are too large to add up (EC-21). */
function excessesOf(profile: FinancialProfile): ExcessContribution[] | null {
  try {
    return findExcessContributions(profile, profile.scenarios[0]?.changes ?? []);
  } catch (error) {
    if (error instanceof RangeError) {
      return null;
    }
    throw error;
  }
}

function partsOf({ startMonth, earners }: FinancialProfile, excess: ExcessContribution) {
  return {
    month: formatMonth(addMonths(startMonth, excess.fromPeriod)),
    deductions: formatCents(excess.deductions),
    pay: formatCents(excess.grossMonthlyIncome),
    earner: earners.find(({ id }) => id === excess.earnerId)?.name ?? '',
  };
}

/**
 * Why a contribution to `accountId` can't be saved: the Earner whose paycheck funds it would go over
 * gross pay in some month. `profile` is the edited one. `null` when it fits.
 */
export function contributionSaveProblem(
  profile: FinancialProfile,
  accountId: string,
): string | null {
  const earnerId = profile.accounts.find(({ id }) => id === accountId)?.earnerId;
  const excesses = excessesOf(profile);
  if (!excesses) {
    return TOO_LARGE_TEXT;
  }
  const excess = excesses.find((found) => found.earnerId === earnerId);
  if (!excess) {
    return null;
  }
  const { month, deductions, pay, earner } = partsOf(profile, excess);
  return `That is more than gross pay allows: ${deductions} a month before tax from ${month}, with a gross pay of ${pay} (${earner}).`;
}

/** What "Try changes" says instead of the Comparison, one sentence per Earner who is over. */
export function contributionScreenProblems(profile: FinancialProfile): string[] {
  const excesses = excessesOf(profile);
  if (!excesses) {
    return [TOO_LARGE_TEXT];
  }
  return excesses.map((excess) => {
    const { month, deductions, pay, earner } = partsOf(profile, excess);
    return `From ${month}, contributions before tax and benefit premiums add up to ${deductions} a month, more than the gross pay of ${pay} (${earner}). Lower or remove a contribution to see the comparison.`;
  });
}
