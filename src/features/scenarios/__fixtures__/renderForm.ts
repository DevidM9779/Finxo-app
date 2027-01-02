import { waitFor } from '@testing-library/react';
import { vi, type Mock } from 'vitest';

import { db } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { storedProfile } from '@/features/items/__fixtures__/openSheets';
import type { FinancialProfile } from '@/schemas/profile';

/** Shared by the tests of the Change forms: a real (in-memory) database. */
export async function storeProfile(profile: FinancialProfile) {
  await db.profiles.clear();
  await profileRepository.save(profile);
  return { onSaved: vi.fn<() => void>(), onClose: vi.fn<() => void>() };
}

/** Waits until a Save is done and returns the stored profile. */
export async function savedProfile(onSaved: Mock<() => void>): Promise<FinancialProfile> {
  await waitFor(() => {
    if (onSaved.mock.calls.length === 0) {
      throw new Error('Not saved yet');
    }
  });
  return storedProfile();
}
