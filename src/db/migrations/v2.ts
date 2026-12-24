import type Dexie from 'dexie';
import { z } from 'zod';

/**
 * Version 2: the unified FinancialProfile (spec 004, ADR 0020).
 *
 * The object store doesn't change: `profiles` still holds one profile under the key `'current'`.
 * The profile inside it does: version 1's two amounts become one Earner and one Expense.
 *
 * This file imports nothing from the app, because schemas and constants keep changing after a
 * release and a migration must not. It has its own copy of everything it needs.
 *
 * Never edit this file once released: add a new `vN.ts` instead (CLAUDE.md).
 */

const PROFILE_KEY = 'current';

/** Ids only have to be unique within the profile, so constants are enough and keep this pure. */
const EARNER_ID = 'b3f1c7de-2a54-4c8e-9d06-5e1f7a90c2b1';
const HOUSING_ID = '7d2e9a40-6b18-4f35-a1c9-08d4e6f7b352';

/** The profile as version 1 stored it, in Cents per month. */
const ProfileV1Schema = z.object({
  grossMonthlyIncome: z.int().min(0),
  monthlyHousingExpense: z.int().min(0),
});

/**
 * Converts a version 1 profile to version 2, or returns `null` if `row` isn't a valid one.
 * `startMonth` (YYYY-MM) is the month of the upgrade: version 1 didn't store any date.
 */
export function upgradeProfileV1(row: unknown, startMonth: string): unknown {
  const result = ProfileV1Schema.safeParse(row);
  if (!result.success) {
    return null;
  }
  const { grossMonthlyIncome, monthlyHousingExpense } = result.data;
  return {
    startMonth,
    earners: [{ id: EARNER_ID, name: 'You', grossMonthlyIncome, benefitPremiums: 0 }],
    otherIncomes: [],
    expenses: [
      {
        id: HOUSING_ID,
        name: 'Housing',
        category: 'housing',
        monthlyAmount: monthlyHousingExpense,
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
}

/**
 * The current calendar month as YYYY-MM, in the user's time zone. A Start month must be from 2000 to
 * 2099, so the year is kept in that range: with a wrong device clock, the upgrade would otherwise
 * replace a valid profile with one that can't be loaded.
 */
function currentMonth(): string {
  const now = new Date();
  const year = Math.min(Math.max(now.getFullYear(), 2000), 2099);
  return `${String(year)}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function v2(db: Dexie): void {
  db.version(2)
    .stores({ profiles: '' })
    .upgrade(async (transaction) => {
      const profiles = transaction.table<unknown, string>('profiles');
      const upgraded = upgradeProfileV1(await profiles.get(PROFILE_KEY), currentMonth());
      // An invalid row stays as it is, and loading it reports the problem.
      if (upgraded !== null) {
        await profiles.put(upgraded, PROFILE_KEY);
      }
    });
}
