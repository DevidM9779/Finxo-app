import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { db, PROFILE_KEY } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { useStoredProfile } from '@/lib/useStoredProfile';
import { sampleProfile } from '@/schemas/__fixtures__/profile';

beforeEach(async () => {
  await db.profiles.clear();
});

describe('useStoredProfile', () => {
  it('is loading first, then missing when nothing is saved', async () => {
    const { result } = renderHook(() => useStoredProfile());
    expect(result.current).toEqual({ status: 'loading' });
    await waitFor(() => {
      expect(result.current).toEqual({ status: 'missing' });
    });
  });

  it('gives the saved profile, and the new one after an update', async () => {
    await profileRepository.save(sampleProfile);
    const { result } = renderHook(() => useStoredProfile());
    await waitFor(() => {
      expect(result.current).toEqual({ status: 'ready', profile: sampleProfile });
    });

    await act(() =>
      profileRepository.update((current) => ({ ...(current ?? sampleProfile), birthYear: 1990 })),
    );
    await waitFor(() => {
      expect(result.current).toMatchObject({ status: 'ready', profile: { birthYear: 1990 } });
    });
  });

  it('reports a stored row that is not valid, and leaves it as it is (EC-9)', async () => {
    const broken = { startMonth: 'December' };
    await db.profiles.put(broken, PROFILE_KEY);
    const { result } = renderHook(() => useStoredProfile());
    await waitFor(() => {
      expect(result.current).toEqual({ status: 'invalid' });
    });
    await expect(db.profiles.get(PROFILE_KEY)).resolves.toEqual(broken);
  });
});
