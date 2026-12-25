import { create } from 'zustand';

/** Selects the tax settings, which have no Node of their own. No Node has this id. */
export const TAX_SETTINGS = 'tax-settings';

interface SankeyState {
  /** What the bottom sheet shows: a Node's id, `TAX_SETTINGS`, or nothing. */
  selected: string | null;
  select: (selected: string) => void;
  clear: () => void;
}

/** What is selected on the Sankey screen. The profile itself is only ever read from Dexie (ADR 0008). */
export const useSankeyStore = create<SankeyState>()((set) => ({
  selected: null,
  select: (selected) => {
    set({ selected });
  },
  clear: () => {
    set({ selected: null });
  },
}));
