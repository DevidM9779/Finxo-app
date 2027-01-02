import { addItem } from '@/db/putInProfile';
import { cents } from '@/engine/money';
import type { FinancialProfile } from '@/schemas/profile';
import type { ProfileAccount } from '@/schemas/profileItems';
import type { Change } from '@/schemas/scenario';

/**
 * Write the Changes of the Scenario (spec 008). Each function returns a new profile and doesn't
 * check it: screens call them through `profileRepository.update()`, which does.
 */

/** The only Scenario gets this name. It isn't shown. */
const SCENARIO_NAME = 'My scenario';

/**
 * Adds a Change, or replaces the one with its id, in place. The first Change creates the Scenario,
 * with `newScenarioId`.
 */
export function putChange(
  profile: FinancialProfile,
  change: Change,
  newScenarioId: string,
): FinancialProfile {
  const [scenario = { id: newScenarioId, name: SCENARIO_NAME, changes: [] }] = profile.scenarios;
  const isStored = scenario.changes.some(({ id }) => id === change.id);
  const changes = isStored
    ? scenario.changes.map((stored) => (stored.id === change.id ? change : stored))
    : [...scenario.changes, change];
  return { ...profile, scenarios: [{ ...scenario, changes }] };
}

/** Removes one Change. An unknown id gives an equal profile. */
export function removeChange(profile: FinancialProfile, changeId: string): FinancialProfile {
  return {
    ...profile,
    scenarios: profile.scenarios.map((scenario) => ({
      ...scenario,
      changes: scenario.changes.filter(({ id }) => id !== changeId),
    })),
  };
}

/** Removes every Change. The Scenario stays, empty. */
export function removeAllChanges(profile: FinancialProfile): FinancialProfile {
  return {
    ...profile,
    scenarios: profile.scenarios.map((scenario) => ({ ...scenario, changes: [] })),
  };
}

/**
 * A new Account in a Scenario (AC-16): the Account goes into the profile with a balance and
 * contribution of 0, so the Baseline stays the same, and its contribution becomes a Change from
 * Period 0.
 */
export function addAccountToScenario(
  profile: FinancialProfile,
  account: ProfileAccount,
  { changeId, scenarioId }: { changeId: string; scenarioId: string },
): FinancialProfile {
  const stored = { ...account, balance: cents(0), monthlyContribution: cents(0) };
  return putChange(
    addItem(profile, 'accounts', stored),
    {
      id: changeId,
      kind: 'contribution-amount',
      accountId: account.id,
      fromPeriod: 0,
      monthlyContribution: account.monthlyContribution,
    },
    scenarioId,
  );
}
