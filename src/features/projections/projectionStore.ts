import { create } from 'zustand';

import type { DollarView } from '@/features/projections/chartPoints';

interface ProjectionState {
  /** Today's dollars or Nominal, for the session. */
  view: DollarView;
  setView: (view: DollarView) => void;
  /** Whether the Assumptions sheet is open. */
  assumptionsOpen: boolean;
  openAssumptions: () => void;
  closeAssumptions: () => void;
}

/** What the user chose to look at. The profile is only ever read from Dexie (ADR 0008). */
export const useProjectionStore = create<ProjectionState>()((set) => ({
  view: 'todaysDollars',
  setView: (view) => {
    set({ view });
  },
  assumptionsOpen: false,
  openAssumptions: () => {
    set({ assumptionsOpen: true });
  },
  closeAssumptions: () => {
    set({ assumptionsOpen: false });
  },
}));
