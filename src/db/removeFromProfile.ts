import type { FinancialProfile } from '@/schemas/profile';
import { changeTargetId, type Change, type Scenario } from '@/schemas/scenario';

/**
 * Remove an item together with everything that points to it, so the profile stays valid (ADR 0020).
 * Each function returns a new profile. An unknown id gives an equal one. Screens call them through
 * `profileRepository.update()`.
 */

/** Drops the Changes of one kind that apply to `targetId`. A Scenario stays, even with none left. */
function withoutChanges(
  scenarios: readonly Scenario[],
  kind: Change['kind'],
  targetId: string,
): Scenario[] {
  return scenarios.map((scenario) => ({
    ...scenario,
    changes: scenario.changes.filter(
      (change) => change.kind !== kind || changeTargetId(change) !== targetId,
    ),
  }));
}

/** Removes a Debt and its Changes. The Asset it financed stays, without the link. */
export function removeDebt(profile: FinancialProfile, id: string): FinancialProfile {
  return {
    ...profile,
    debts: profile.debts.filter((debt) => debt.id !== id),
    assets: profile.assets.map((asset) => {
      const { debtId, ...unlinked } = asset;
      return debtId === id ? unlinked : asset;
    }),
    scenarios: withoutChanges(profile.scenarios, 'extra-payment', id),
  };
}

/** Removes an Expense and its Changes. */
export function removeExpense(profile: FinancialProfile, id: string): FinancialProfile {
  return {
    ...profile,
    expenses: profile.expenses.filter((expense) => expense.id !== id),
    scenarios: withoutChanges(profile.scenarios, 'expense-amount', id),
  };
}

/** Removes an Account and its Changes. SpareCash that went to it goes to the default again. */
export function removeAccount(profile: FinancialProfile, id: string): FinancialProfile {
  const { spareCashAccountId, ...automatic } = profile.assumptions;
  return {
    ...profile,
    assumptions: spareCashAccountId === id ? automatic : profile.assumptions,
    accounts: profile.accounts.filter((account) => account.id !== id),
    scenarios: withoutChanges(profile.scenarios, 'contribution-amount', id),
  };
}

/** Removes an OtherIncome. Nothing points to one. */
export function removeOtherIncome(profile: FinancialProfile, id: string): FinancialProfile {
  return { ...profile, otherIncomes: profile.otherIncomes.filter((income) => income.id !== id) };
}

/** Removes an Asset. The Debt that financed it stays. */
export function removeAsset(profile: FinancialProfile, id: string): FinancialProfile {
  return { ...profile, assets: profile.assets.filter((asset) => asset.id !== id) };
}

/**
 * Removes an Earner. `accounts` decides what happens to the Accounts their paycheck funds (ADR 0022):
 * - `remove`: they go too, with their Changes.
 * - `move`: the other Earner funds them. The profile is invalid if that Earner's pay is too low.
 *
 * Removing the only Earner also gives an invalid profile, which `update()` refuses. The FilingStatus
 * stays, because only the user knows it.
 */
export function removeEarner(
  profile: FinancialProfile,
  id: string,
  accounts: 'remove' | 'move',
): FinancialProfile {
  const linked = profile.accounts.filter(({ earnerId }) => earnerId === id);
  const earners = profile.earners.filter((earner) => earner.id !== id);
  if (accounts === 'remove') {
    return linked.reduce((rest, account) => removeAccount(rest, account.id), {
      ...profile,
      earners,
    });
  }
  const otherEarnerId = earners[0]?.id;
  return {
    ...profile,
    earners,
    accounts: profile.accounts.map((account) =>
      linked.includes(account) && otherEarnerId !== undefined
        ? { ...account, earnerId: otherEarnerId }
        : account,
    ),
  };
}
