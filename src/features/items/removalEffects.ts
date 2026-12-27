import type { ItemList } from '@/db/putInProfile';
import {
  removeAccount,
  removeAsset,
  removeDebt,
  removeEarner,
  removeExpense,
  removeOtherIncome,
} from '@/db/removeFromProfile';
import { spareCashAccount } from '@/engine/scenario/spareCashAccount';
import { FILING_STATUS_NAMES, SIMULATED_POT_NAME } from '@/lib/itemNames';
import type { FinancialProfile } from '@/schemas/profile';

/** What happens to the Accounts that a removed Earner's paycheck funds (AC-17). */
export type LinkedAccounts = 'remove' | 'move';

/** Removes an item of any list. `accounts` only matters for an Earner. */
export function removeItem(
  profile: FinancialProfile,
  list: ItemList,
  id: string,
  accounts: LinkedAccounts = 'remove',
): FinancialProfile {
  switch (list) {
    case 'earners':
      return removeEarner(profile, id, accounts);
    case 'otherIncomes':
      return removeOtherIncome(profile, id);
    case 'expenses':
      return removeExpense(profile, id);
    case 'debts':
      return removeDebt(profile, id);
    case 'accounts':
      return removeAccount(profile, id);
    case 'assets':
      return removeAsset(profile, id);
  }
}

const changeCount = ({ scenarios }: FinancialProfile) =>
  scenarios.reduce((count, { changes }) => count + changes.length, 0);

/**
 * What else changes when an item is removed, one sentence each (AC-16). It compares the profile with
 * what the removal leaves, so the confirmation can't promise something else than what happens.
 */
export function removalEffects(
  profile: FinancialProfile,
  list: ItemList,
  id: string,
  accounts?: LinkedAccounts,
): string[] {
  const left = removeItem(profile, list, id, accounts);
  const unlinked = profile.assets.filter(
    (asset) =>
      asset.debtId !== undefined &&
      left.assets.some((kept) => kept.id === asset.id && kept.debtId === undefined),
  );
  const changes = changeCount(profile) - changeCount(left);
  const receiving = spareCashAccount(profile);
  const spareCashMoves =
    receiving !== null && !left.accounts.some((account) => account.id === receiving.id);
  return [
    ...(list === 'earners'
      ? [
          `Your filing status stays ${FILING_STATUS_NAMES[left.assumptions.filingStatus]}. You can change it in the tax settings.`,
        ]
      : []),
    ...unlinked.map(({ name }) => `${name} stays, without a linked debt.`),
    ...(spareCashMoves
      ? [
          `Spare cash in your projection then goes to ${spareCashAccount(left)?.name ?? SIMULATED_POT_NAME}.`,
        ]
      : []),
    ...(changes === 1 ? ['1 change in your scenario is removed too.'] : []),
    ...(changes > 1 ? [`${String(changes)} changes in your scenario are removed too.`] : []),
  ];
}
