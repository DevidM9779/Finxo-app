import { useLiveQuery } from 'dexie-react-hooks';

import { profileRepository } from '@/db/profileRepository';
import type { FinancialProfile } from '@/schemas/profile';

export type StoredProfile =
  /** The first read hasn't finished: it isn't known yet whether a profile exists. */
  | { status: 'loading' }
  /** Nothing has been saved on this device yet. */
  | { status: 'missing' }
  /** Something is stored, but it can't be read. It is left as it is. */
  | { status: 'invalid' }
  | { status: 'ready'; profile: FinancialProfile };

async function readProfile(): Promise<StoredProfile> {
  try {
    const profile = await profileRepository.load();
    return profile === null ? { status: 'missing' } : { status: 'ready', profile };
  } catch {
    return { status: 'invalid' };
  }
}

/**
 * The saved FinancialProfile, updated whenever it changes. A failed read is a status, not an
 * exception, because an error thrown while rendering would leave the user with a blank page.
 */
export function useStoredProfile(): StoredProfile {
  return useLiveQuery(readProfile) ?? { status: 'loading' };
}
