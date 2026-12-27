import type { FinancialProfile } from '@/schemas/profile';

import { monthsBetween } from './monthsBetween';
import { moveChanges } from './moveChanges';
import { moveDebt } from './moveDebt';

/**
 * The profile with a later Start month (spec 006, ADR 0022): loans are estimated, and Changes keep
 * their calendar date. Everything else stays as entered. The Start month never moves backward, so
 * the same or an earlier month gives the same profile.
 */
export function moveStartMonth(profile: FinancialProfile, to: string): FinancialProfile {
  const periods = monthsBetween(profile.startMonth, to);
  if (periods <= 0) {
    return profile;
  }
  return {
    ...profile,
    startMonth: to,
    debts: profile.debts.map((debt) => moveDebt(debt, periods)),
    scenarios: profile.scenarios.map((scenario) => ({
      ...scenario,
      changes: moveChanges(scenario.changes, periods),
    })),
  };
}
