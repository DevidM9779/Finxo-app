import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createFinxoDb, PROFILE_KEY, type FinxoDb } from '@/db/database';
import {
  createProfileRepository,
  StoredProfileInvalidError,
  type ProfileRepository,
} from '@/db/profileRepository';
import { cents } from '@/engine/money';
import type { FinancialProfile } from '@/schemas/profile';

const profile: FinancialProfile = {
  grossMonthlyIncome: cents(500_000),
  monthlyHousingExpense: cents(150_050),
};

let db: FinxoDb;
let repository: ProfileRepository;

beforeEach(() => {
  db = createFinxoDb(`finxo-test-${crypto.randomUUID()}`);
  repository = createProfileRepository(db);
});

afterEach(async () => {
  await db.delete();
});

describe('profileRepository', () => {
  it('returns null when nothing has been saved', async () => {
    await expect(repository.load()).resolves.toBeNull();
  });

  it('loads what it saved', async () => {
    await repository.save(profile);
    await expect(repository.load()).resolves.toEqual(profile);
  });

  it('keeps a single profile, replacing the previous one', async () => {
    await repository.save(profile);
    const updated = { ...profile, monthlyHousingExpense: cents(0) };
    await repository.save(updated);

    await expect(repository.load()).resolves.toEqual(updated);
    await expect(db.profiles.count()).resolves.toBe(1);
  });

  it('persists across database handles', async () => {
    await repository.save(profile);
    const reopened = createFinxoDb(db.name);
    await expect(createProfileRepository(reopened).load()).resolves.toEqual(profile);
    reopened.close();
  });

  it('throws a clear error when the stored data is invalid', async () => {
    await db.profiles.put({ grossMonthlyIncome: '5000', monthlyHousingExpense: 1.5 }, PROFILE_KEY);
    await expect(repository.load()).rejects.toBeInstanceOf(StoredProfileInvalidError);
  });

  it('refuses to save an invalid profile', async () => {
    const invalid = {
      grossMonthlyIncome: 10.5,
      monthlyHousingExpense: 0,
    } as unknown as FinancialProfile;
    await expect(repository.save(invalid)).rejects.toThrow();
    await expect(db.profiles.count()).resolves.toBe(0);
  });
});
