import { create } from 'zustand';

import type { ItemList } from '@/db/putInProfile';
import type { ExpenseCategory } from '@/schemas/profileItems';

/** Which item sheet is open. The balances sheet updates every balance at once. */
export type OpenSheet =
  | {
      kind: 'add';
      list: ItemList;
      /** The category a new Expense starts with. */
      category?: ExpenseCategory;
    }
  | { kind: 'edit'; list: ItemList; id: string }
  | { kind: 'balances' };

interface ItemsState {
  sheet: OpenSheet | null;
  open: (sheet: OpenSheet) => void;
  close: () => void;
}

/**
 * The open item sheet, on any screen. What the user types lives in the form, and the profile itself
 * is only ever read from Dexie (ADR 0008).
 */
export const useItemsStore = create<ItemsState>()((set) => ({
  sheet: null,
  open: (sheet) => {
    set({ sheet });
  },
  close: () => {
    set({ sheet: null });
  },
}));
