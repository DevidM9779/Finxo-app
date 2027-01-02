import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  backupContents,
  backupFileName,
  readProblem,
  runsLowered,
} from '@/features/backup/backupText';
import { sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

const onlyEarner: FinancialProfile = FinancialProfileSchema.parse({
  ...sampleProfile,
  earners: sampleProfile.earners.slice(0, 1),
  otherIncomes: [],
  expenses: [],
  debts: [],
  accounts: [],
  assets: [],
  scenarios: [{ id: testId(900), name: 'Plan', changes: [] }],
});

/** The sum of every number in the text. */
const total = (text: string) =>
  (text.match(/\d+/g) ?? []).reduce((sum, number) => sum + Number(number), 0);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('backupFileName (spec 009: AC-5)', () => {
  it('names the file after the date', () => {
    expect(backupFileName(new Date(2026, 11, 27, 9))).toBe('finxo-backup-2026-12-27.json');
  });

  it("uses the user's date when UTC is a day ahead (EC-11)", () => {
    vi.stubEnv('TZ', 'America/New_York');
    const lateEvening = new Date('2026-12-28T04:30:00.000Z');
    expect(backupFileName(lateEvening)).toBe('finxo-backup-2026-12-27.json');
  });

  it('holds the local year, month and day, with zeros', () => {
    const date = fc.date({
      min: new Date(2000, 0, 1),
      max: new Date(2099, 11, 31, 23, 59),
      noInvalidDate: true,
    });
    const two = (value: number) => String(value).padStart(2, '0');
    fc.assert(
      fc.property(date, (now) => {
        expect(backupFileName(now)).toBe(
          `finxo-backup-${String(now.getFullYear())}-${two(now.getMonth() + 1)}-${two(now.getDate())}.json`,
        );
      }),
    );
  });
});

describe('backupContents (spec 009: AC-10)', () => {
  it('counts every kind of item and the Changes', () => {
    expect(backupContents(sampleProfile)).toBe(
      '1 earner, 1 other income, 3 expenses, 2 debts, 3 accounts, 2 assets, and 3 changes',
    );
  });

  it('leaves out kinds with no items, and an empty Scenario (EC-15)', () => {
    expect(backupContents(onlyEarner)).toBe('1 earner');
    expect(backupContents({ ...onlyEarner, scenarios: [] })).toBe('1 earner');
  });

  it('joins two kinds with "and"', () => {
    const profile = { ...onlyEarner, expenses: sampleProfile.expenses.slice(0, 2) };
    expect(backupContents(profile)).toBe('1 earner and 2 expenses');
  });

  it('counts an item called <b>Rent</b> without naming it (EC-9)', () => {
    const expenses = sampleProfile.expenses
      .slice(0, 1)
      .map((expense) => ({ ...expense, name: '<b>Rent</b>' }));
    expect(backupContents({ ...onlyEarner, expenses })).toBe('1 earner and 1 expense');
  });

  it('adds up to the number of items and Changes', () => {
    fc.assert(
      fc.property(profileArbitrary(), (profile) => {
        const { earners, otherIncomes, expenses, debts, accounts, assets, scenarios } = profile;
        const items = [earners, otherIncomes, expenses, debts, accounts, assets];
        const changes = scenarios[0]?.changes.length ?? 0;
        expect(total(backupContents(profile))).toBe(
          items.reduce((sum, list) => sum + list.length, changes),
        );
      }),
    );
  });
});

describe('readProblem (spec 009: AC-9)', () => {
  it.each([
    ['too-large', 'This file is too large to be a Finxo backup. Nothing was changed.'],
    ['not-a-backup', "This isn't a Finxo backup file. Nothing was changed."],
    [
      'newer-version',
      'This backup comes from a newer version of Finxo. Reload the app and try again. Nothing was changed.',
    ],
    [
      'invalid-profile',
      "This backup is damaged or was edited, so it can't be restored. Nothing was changed.",
    ],
  ] as const)('explains %s', (reason, message) => {
    expect(readProblem(reason)).toBe(message);
  });
});

describe('runsLowered (spec 009: AC-11)', () => {
  it('gives both numbers', () => {
    expect(runsLowered({ kind: 'runs-lowered', from: 5000, to: 1000 })).toBe(
      'This backup used 5,000 simulation runs. Finxo lowers it to 1,000 to keep the app fast.',
    );
  });
});
