import type { FinancialProfile } from '@/schemas/profile';
import type { ProfileEarner } from '@/schemas/profileItems';

/**
 * Add an item to a FinancialProfile, or replace one (spec 006). Each function returns a new profile
 * and doesn't check it: screens call them through `profileRepository.update()`, which does.
 */

/** The lists of a FinancialProfile whose items the user can edit. */
export type ItemList = 'earners' | 'otherIncomes' | 'expenses' | 'debts' | 'accounts' | 'assets';

/** One item of a list. */
export type ItemOf<List extends ItemList> = FinancialProfile[List][number];

/** Replaces the item with the same id, in place. If it is gone, nothing changes (EC-12). */
export function replaceItem<List extends ItemList>(
  profile: FinancialProfile,
  list: List,
  item: ItemOf<List>,
): FinancialProfile {
  return {
    ...profile,
    [list]: profile[list].map((stored) => (stored.id === item.id ? item : stored)),
  };
}

/** Adds an item at the end. If its id is already there, replaces that item (EC-11). */
export function addItem<List extends ItemList>(
  profile: FinancialProfile,
  list: List,
  item: ItemOf<List>,
): FinancialProfile {
  return profile[list].some(({ id }) => id === item.id)
    ? replaceItem(profile, list, item)
    : { ...profile, [list]: [...profile[list], item] };
}

/**
 * Adds an Earner. With two Earners, the FilingStatus becomes `married-filing-jointly`, because no
 * other one allows two (ADR 0022).
 */
export function addEarner(profile: FinancialProfile, earner: ProfileEarner): FinancialProfile {
  const added = addItem(profile, 'earners', earner);
  return added.earners.length < 2
    ? added
    : {
        ...added,
        assumptions: { ...added.assumptions, filingStatus: 'married-filing-jointly' },
      };
}
