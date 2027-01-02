import { cents, type Cents } from '@/engine/money';
import { excessDeductions, type FinancialProfile } from '@/schemas/profile';
import type { Change } from '@/schemas/scenario';

import { timeline } from './timeline';

/** An Earner whose PreTaxDeductions in a Scenario are more than their gross pay. */
export interface ExcessContribution {
  earnerId: string;
  /** The first month in which this happens. */
  fromPeriod: number;
  deductions: Cents;
  grossMonthlyIncome: Cents;
}

/**
 * Per Earner, the first month in which PreTaxDeductions are more than gross pay, with the Changes
 * applied (AC-8). Pay and contributions rise at the same rate, so comparing them in the Start
 * month's dollars once per segment covers every month. It is the rule of `FinancialProfileSchema`.
 * `profile` and `changes` must already be parsed.
 */
export function findExcessContributions(
  profile: FinancialProfile,
  changes: readonly Change[],
): ExcessContribution[] {
  const found = new Map<string, ExcessContribution>();
  for (const segment of timeline(profile, changes)) {
    for (const { earnerId, index, deductions } of excessDeductions(segment.profile)) {
      if (!found.has(earnerId)) {
        found.set(earnerId, {
          earnerId,
          fromPeriod: segment.fromPeriod,
          // Throws a `RangeError` for amounts outside the safe range, like the rest of the engine.
          deductions: cents(deductions),
          grossMonthlyIncome: cents(segment.profile.earners[index]?.grossMonthlyIncome ?? NaN),
        });
      }
    }
  }
  return [...found.values()];
}
