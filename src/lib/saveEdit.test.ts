import { beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { saveEdit } from '@/lib/saveEdit';
import { sampleProfile } from '@/schemas/__fixtures__/profile';
import type { FinancialProfile } from '@/schemas/profile';

const older = (profile: FinancialProfile): FinancialProfile => ({ ...profile, birthYear: 1980 });

beforeEach(async () => {
  await db.profiles.clear();
  await profileRepository.save(sampleProfile);
});

describe('saveEdit with a check', () => {
  it('saves nothing when the check gives a reason', async () => {
    expect(await saveEdit(older, () => 'No.')).toBe('No.');
    expect(await profileRepository.load()).toEqual(sampleProfile);
  });

  it('gives the check the edited profile, built from the stored one', async () => {
    const check = vi.fn<(edited: FinancialProfile) => string | null>(() => null);
    await profileRepository.save({ ...sampleProfile, birthYear: 1970 });

    expect(
      await saveEdit((profile) => ({ ...profile, birthYear: (profile.birthYear ?? 0) + 1 }), check),
    ).toBeNull();
    expect(check).toHaveBeenCalledWith({ ...sampleProfile, birthYear: 1971 });
    expect((await profileRepository.load())?.birthYear).toBe(1971);
  });

  it('refuses what the schema refuses before the check runs', async () => {
    const check = vi.fn(() => null);
    const reason = await saveEdit((profile) => ({ ...profile, earners: [] }), check);
    expect(reason).toContain('At least one earner is needed.');
    expect(check).not.toHaveBeenCalled();
  });

  it('works as before without a check', async () => {
    expect(await saveEdit(older)).toBeNull();
    expect((await profileRepository.load())?.birthYear).toBe(1980);
  });
});
