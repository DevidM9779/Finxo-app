import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFinxoDb, PROFILE_KEY, PROFILE_SCHEMA_VERSION, type FinxoDb } from '@/db/database';
import {
  createProfileRepository,
  NewerDatabaseError,
  StoredProfileInvalidError,
  type ProfileRepository,
} from '@/db/profileRepository';
import { cents } from '@/engine/money';
import { sampleProfile as profile, testId } from '@/schemas/__fixtures__/profile';
import type { FinancialProfile } from '@/schemas/profile';

/** The same profile with fractional Cents, which the schema doesn't allow. */
const invalidProfile = {
  ...profile,
  otherIncomes: [{ id: testId(100), name: 'Side job', monthlyAmount: 10.5 }],
} as unknown as FinancialProfile;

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
    const updated = { ...profile, otherIncomes: [] };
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
    await expect(repository.save(invalidProfile)).rejects.toThrow();
    await expect(db.profiles.count()).resolves.toBe(0);
  });
});

describe('profileRepository.update (AC-16)', () => {
  const withoutOtherIncomes = { ...profile, otherIncomes: [] };

  it('passes null when nothing has been saved, then saves and returns the result', async () => {
    const change = vi.fn(() => profile);
    await expect(repository.update(change)).resolves.toEqual(profile);
    expect(change).toHaveBeenCalledExactlyOnceWith(null);
    await expect(repository.load()).resolves.toEqual(profile);
  });

  it('passes the saved profile', async () => {
    await repository.save(profile);
    const change = vi.fn(() => withoutOtherIncomes);
    await repository.update(change);
    expect(change).toHaveBeenCalledExactlyOnceWith(profile);
    await expect(repository.load()).resolves.toEqual(withoutOtherIncomes);
    await expect(db.profiles.count()).resolves.toBe(1);
  });

  it('saves nothing when the change throws (EC-14)', async () => {
    await repository.save(profile);
    const failure = new Error('No change');
    await expect(
      repository.update(() => {
        throw failure;
      }),
    ).rejects.toBe(failure);
    await expect(repository.load()).resolves.toEqual(profile);
  });

  it('saves nothing when the result is invalid (EC-14)', async () => {
    await repository.save(profile);
    await expect(repository.update(() => invalidProfile)).rejects.toThrow();
    await expect(repository.load()).resolves.toEqual(profile);
  });

  it('does not run the change when the stored data is invalid', async () => {
    await db.profiles.put({ grossMonthlyIncome: '5000' }, PROFILE_KEY);
    const change = vi.fn(() => profile);
    await expect(repository.update(change)).rejects.toBeInstanceOf(StoredProfileInvalidError);
    expect(change).not.toHaveBeenCalled();
  });

  it('keeps all of 20 edits that start at the same time (EC-15)', async () => {
    await repository.save(profile);
    const added = Array.from({ length: 20 }, (_, i) => ({
      id: testId(100 + i),
      name: `Expense ${String(i)}`,
      category: 'other' as const,
      monthlyAmount: cents(i),
    }));
    await Promise.all(
      added.map((expense) =>
        repository.update((current) => {
          const { expenses, ...rest } = current ?? profile;
          return { ...rest, expenses: [...expenses, expense] };
        }),
      ),
    );
    const saved = await repository.load();
    expect(saved?.expenses).toHaveLength(profile.expenses.length + 20);
    expect(saved?.expenses).toEqual(expect.arrayContaining([...profile.expenses, ...added]));
  });
});

describe('a database that a newer version of the app has upgraded (spec 009: EC-12)', () => {
  /** Something this version of the app can't read. */
  const newerRow = { shape: 'newer' };

  async function upgradeElsewhere(row: object = newerRow) {
    await repository.save(profile);
    db.close({ disableAutoOpen: false });
    const newer = new Dexie(db.name);
    newer.version(PROFILE_SCHEMA_VERSION + 1).stores({ profiles: '' });
    await newer.open();
    await newer.table('profiles').put(row, PROFILE_KEY);
    newer.close();
  }

  it('refuses to save over its data', async () => {
    await upgradeElsewhere();

    await expect(repository.save(profile)).rejects.toBeInstanceOf(NewerDatabaseError);
    await expect(db.profiles.get(PROFILE_KEY)).resolves.toEqual(newerRow);
  });

  it.each([
    ['this version cannot read', newerRow],
    // A newer version may only add fields, which this version's schema would drop.
    ['still passes the current schema', { ...profile, addedLater: true }],
  ])('reads it as invalid when the row %s', async (_, row) => {
    await upgradeElsewhere(row);

    await expect(repository.load()).rejects.toBeInstanceOf(StoredProfileInvalidError);
    await expect(db.profiles.get(PROFILE_KEY)).resolves.toEqual(row);
  });
});
