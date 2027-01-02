import { create } from 'zustand';

import type { Change } from '@/schemas/scenario';

/** Which form of a Change is open. */
export type OpenChangeForm =
  | {
      kind: 'add';
      change: Change['kind'];
      /** The item to fill in. */
      targetId?: string;
      /** Items to offer first, when none is filled in. */
      first?: readonly string[];
    }
  | { kind: 'add-account' }
  | { kind: 'edit'; id: string };

interface ScenarioState {
  form: OpenChangeForm | null;
  open: (form: OpenChangeForm) => void;
  close: () => void;
}

/**
 * The open form of a Change, on any screen. What the user types lives in the form, and the profile
 * itself is only ever read from Dexie (ADR 0008).
 */
export const useScenarioStore = create<ScenarioState>()((set) => ({
  form: null,
  open: (form) => {
    set({ form });
  },
  close: () => {
    set({ form: null });
  },
}));
