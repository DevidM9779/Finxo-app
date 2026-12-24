import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFinxoDb, PROFILE_KEY, PROFILE_SCHEMA_VERSION, type FinxoDb } from '@/db/database';
import { v1 } from '@/db/migrations/v1';
import { upgradeProfileV1 } from '@/db/migrations/v2';
import { createProfileRepository, StoredProfileInvalidError } from '@/db/profileRepository';
import { FinancialProfileSchema } from '@/schemas/profile';

/** A row as version 1 stored it. */
const v1Row = { grossMonthlyIncome: 500_000, monthlyHousingExpense: 150_050 };

/** The same data as a version 2 profile, upgraded in December 2026 (AC-14). */
const upgradedProfile = {
  startMonth: '2026-12',
  earners: [
    {
      id: expect.any(String) as string,
      name: 'You',
      grossMonthlyIncome: 500_000,
      benefitPremiums: 0,
    },
  ],
  otherIncomes: [],
  expenses: [
    {
      id: expect.any(String) as string,
      name: 'Housing',
      category: 'housing',
      monthlyAmount: 150_050,
    },
  ],
  debts: [],
  accounts: [],
  assets: [],
  assumptions: {
    inflationBps: 300,
    runs: 1_000,
    blockYears: 5,
    filingStatus: 'single',
    stateTaxRateBps: 0,
    taxOverrides: {},
    targetAge: 67,
  },
  scenarios: [],
};

describe('upgradeProfileV1', () => {
  it('turns income into an Earner and housing into an Expense (AC-14)', () => {
    const upgraded = upgradeProfileV1(v1Row, '2026-12');
    expect(upgraded).toEqual(upgradedProfile);
    expect(upgraded).not.toHaveProperty('birthYear');
    // Nothing is missing, dropped or filled in later by the schema.
    expect(FinancialProfileSchema.parse(upgraded)).toEqual(upgraded);
  });

  it('keeps housing 0 as an Expense of 0 (EC-13)', () => {
    const upgraded = upgradeProfileV1({ ...v1Row, monthlyHousingExpense: 0 }, '2026-12');
    expect(FinancialProfileSchema.parse(upgraded).expenses).toMatchObject([
      { name: 'Housing', monthlyAmount: 0 },
    ]);
  });

  it.each([
    ['a string amount', { ...v1Row, grossMonthlyIncome: '500000' }],
    ['a fractional amount', { ...v1Row, monthlyHousingExpense: 1.5 }],
    ['a negative amount', { ...v1Row, grossMonthlyIncome: -1 }],
    ['an unsafe integer', { ...v1Row, grossMonthlyIncome: 2 ** 53 }],
    ['a missing field', { grossMonthlyIncome: 500_000 }],
    ['null', null],
    ['no row', undefined],
  ])('returns null for %s (EC-12)', (_label, row) => {
    expect(upgradeProfileV1(row, '2026-12')).toBeNull();
  });
});

describe('opening a version 1 database', () => {
  let name: string;
  let db: FinxoDb;

  beforeEach(() => {
    name = `finxo-test-${crypto.randomUUID()}`;
    // Only the date is fake: fake-indexeddb needs real timers.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 24) });
  });

  afterEach(async () => {
    vi.useRealTimers();
    await db.delete();
  });

  /** Creates the database as version 1 did, with or without a stored profile, and closes it. */
  async function createV1Database(row?: unknown) {
    const oldDb = new Dexie(name);
    v1(oldDb);
    await oldDb.open();
    expect(oldDb.verno).toBe(1);
    if (row !== undefined) {
      await oldDb.table<unknown, string>('profiles').put(row, PROFILE_KEY);
    }
    oldDb.close();
  }

  it('upgrades the saved profile (AC-14, AC-15)', async () => {
    await createV1Database(v1Row);
    db = createFinxoDb(name);
    await expect(createProfileRepository(db).load()).resolves.toEqual(upgradedProfile);
    expect(db.verno).toBe(PROFILE_SCHEMA_VERSION);
    expect(PROFILE_SCHEMA_VERSION).toBe(2);
    await expect(db.profiles.count()).resolves.toBe(1);
  });

  it('upgrades only once: the Start month stays the same later', async () => {
    await createV1Database(v1Row);
    db = createFinxoDb(name);
    const upgraded = await createProfileRepository(db).load();
    db.close();

    vi.setSystemTime(new Date(2027, 5, 1));
    db = createFinxoDb(name);
    await expect(createProfileRepository(db).load()).resolves.toEqual(upgraded);
  });

  it.each([
    ['before 2000', new Date(1970, 0, 1), '2000-01'],
    ['in 1999', new Date(1999, 11, 31), '2000-12'],
    ['in 2000', new Date(2000, 0, 1), '2000-01'],
    ['in 2099', new Date(2099, 11, 31), '2099-12'],
    ['after 2099', new Date(2100, 0, 1), '2099-01'],
  ])('keeps the profile usable when the device clock is %s', async (_label, now, startMonth) => {
    await createV1Database(v1Row);
    vi.setSystemTime(now);
    db = createFinxoDb(name);
    await expect(createProfileRepository(db).load()).resolves.toEqual({
      ...upgradedProfile,
      startMonth,
    });
  });

  it('leaves an invalid row untouched, and loading it reports the problem (EC-12)', async () => {
    const invalidRow = { grossMonthlyIncome: '5000', monthlyHousingExpense: 1.5 };
    await createV1Database(invalidRow);
    db = createFinxoDb(name);
    await expect(createProfileRepository(db).load()).rejects.toBeInstanceOf(
      StoredProfileInvalidError,
    );
    await expect(db.profiles.get(PROFILE_KEY)).resolves.toEqual(invalidRow);
  });

  it('has no profile when none was saved (EC-12)', async () => {
    await createV1Database();
    db = createFinxoDb(name);
    await expect(createProfileRepository(db).load()).resolves.toBeNull();
    await expect(db.profiles.count()).resolves.toBe(0);
  });
});
