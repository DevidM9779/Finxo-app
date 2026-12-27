import type { ItemList } from '@/db/putInProfile';
import { LIST_CAPS, type FinancialProfile } from '@/schemas/profile';

/** The words for the lists of a FinancialProfile, and what to say when one is full (EC-1). */

export const ADD_LABELS: Record<ItemList, string> = {
  earners: 'Add earner',
  otherIncomes: 'Add other income',
  expenses: 'Add expense',
  debts: 'Add debt',
  accounts: 'Add account',
  assets: 'Add asset',
};

export const LIST_NAMES: Record<ItemList, string> = {
  earners: 'earners',
  otherIncomes: 'other incomes',
  expenses: 'expenses',
  debts: 'debts',
  accounts: 'accounts',
  assets: 'assets',
};

export const hasRoom = (profile: FinancialProfile, list: ItemList) =>
  profile[list].length < LIST_CAPS[list];

/**
 * Why there is no Add button, or `null` when there is one. Nothing for Earners: two are a household,
 * not a limit that someone runs into.
 */
export function limitLine(profile: FinancialProfile, list: ItemList): string | null {
  return hasRoom(profile, list) || list === 'earners'
    ? null
    : `You've reached the limit of ${String(LIST_CAPS[list])} ${LIST_NAMES[list]}.`;
}
