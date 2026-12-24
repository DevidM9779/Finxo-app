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

/** Removes an Account and its Changes. */
export function removeAccount(profile: FinancialProfile, id: string): FinancialProfile {
  return {
    ...profile,
    accounts: profile.accounts.filter((account) => account.id !== id),
    scenarios: withoutChanges(profile.scenarios, 'contribution-amount', id),
  };
}
