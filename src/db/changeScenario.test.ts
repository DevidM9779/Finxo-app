import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  addAccountToScenario,
  putChange,
  removeAllChanges,
  removeChange,
} from '@/db/changeScenario';
import { growthDatasets } from '@/engine/__fixtures__/growth';
import { cents } from '@/engine/money';
import { projectBaseline } from '@/engine/scenario/projectBaseline';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import type { ProfileAccount } from '@/schemas/profileItems';
import { HistoricalReturnsSchema } from '@/schemas/returns';
import type { Change } from '@/schemas/scenario';

const varying = HistoricalReturnsSchema.parse(growthDatasets.varying);
const bare: FinancialProfile = { ...sampleProfile, scenarios: [] };
const ids = { changeId: testId(600), scenarioId: testId(601) };

const change: Change = {
  id: testId(602),
  kind: 'expense-amount',
  expenseId: sampleIds.diningOut,
  fromPeriod: 3,
  monthlyAmount: cents(20_000),
};

const account: ProfileAccount = {
  id: testId(603),
  name: 'New 401(k)',
  type: '401k',
  balance: cents(999),
  monthlyContribution: cents(12_000),
  allocation: { stocksBps: 8_000, bondsBps: 2_000, cashBps: 0 },
  employerMatch: { tiers: [{ matchRateBps: 5_000, payShareBps: 600 }] },
  earnerId: sampleIds.you,
};

describe('putChange and removing Changes', () => {
  it('creates "My scenario" with the first Change (AC-15)', () => {
    expect(putChange(bare, change, ids.scenarioId).scenarios).toEqual([
      { id: ids.scenarioId, name: 'My scenario', changes: [change] },
    ]);
  });

  it('adds to the Scenario, and replaces a Change with the same id in place', () => {
    const added = putChange(sampleProfile, change, ids.scenarioId);
    expect(added.scenarios[0]?.changes.map(({ id }) => id)).toEqual([
      ...(sampleProfile.scenarios[0]?.changes.map(({ id }) => id) ?? []),
      change.id,
    ]);
    const first = sampleProfile.scenarios[0]?.changes[0];
    const replaced = putChange(added, { ...change, id: first?.id ?? '' }, ids.scenarioId);
    expect(replaced.scenarios[0]?.changes).toHaveLength(added.scenarios[0]?.changes.length ?? 0);
    expect(replaced.scenarios[0]?.changes[0]?.kind).toBe('expense-amount');
    expect(replaced.scenarios[0]?.id).toBe(sampleIds.scenario);
  });

  it('removes one Change, and all of them, keeping the empty Scenario', () => {
    const one = removeChange(sampleProfile, sampleIds.expenseChange);
    expect(one.scenarios[0]?.changes.map(({ id }) => id)).toEqual([
      sampleIds.extraPaymentChange,
      sampleIds.contributionChange,
    ]);
    expect(removeAllChanges(sampleProfile).scenarios).toEqual([
      { ...sampleProfile.scenarios[0], changes: [] },
    ]);
    expect(removeAllChanges(bare)).toEqual(bare);
  });

  it('cannot set the same amount twice from the same month (EC-1)', () => {
    const twice = putChange(
      putChange(bare, change, ids.scenarioId),
      { ...change, id: testId(604) },
      ids.scenarioId,
    );
    expect(FinancialProfileSchema.safeParse(twice).error?.issues[0]?.message).toBe(
      'Another change already sets this amount from the same month.',
    );
  });
});

describe('addAccountToScenario (AC-16)', () => {
  it('stores the Account with 0 and 0, and a Change for its contribution from Period 0', () => {
    const added = addAccountToScenario(bare, account, ids);
    expect(added.accounts.at(-1)).toEqual({ ...account, balance: 0, monthlyContribution: 0 });
    expect(added.scenarios[0]?.changes).toEqual([
      {
        id: ids.changeId,
        kind: 'contribution-amount',
        accountId: account.id,
        fromPeriod: 0,
        monthlyContribution: 12_000,
      },
    ]);
    expect(FinancialProfileSchema.parse(added)).toEqual(added);
    // Saving twice adds it once.
    expect(addAccountToScenario(added, account, ids)).toEqual(added);
  });
});

describe('removing the Change of a new Account (EC-18)', () => {
  it('leaves the Account in the profile with 0 and 0, and no Change', () => {
    const removed = removeChange(addAccountToScenario(bare, account, ids), ids.changeId);
    expect(removed.accounts.at(-1)).toEqual({ ...account, balance: 0, monthlyContribution: 0 });
    expect(removed.scenarios[0]?.changes).toEqual([]);
    expect(FinancialProfileSchema.parse(removed)).toEqual(removed);
  });
});

describe('writing Changes: properties', () => {
  const arbitraryProfile = profileArbitrary({ maxRuns: 100 });

  it('gives valid profiles, and removeChange undoes putChange of a new Change', () => {
    fc.assert(
      fc.property(arbitraryProfile, (profile) => {
        const [expense] = profile.expenses;
        fc.pre(profile.scenarios.length > 0 && expense !== undefined);
        const added: Change = {
          id: testId(700),
          kind: 'expense-amount',
          expenseId: expense.id,
          fromPeriod: 599,
          monthlyAmount: cents(1),
        };
        const before = structuredClone(profile);
        const put = putChange(profile, added, ids.scenarioId);
        expect(FinancialProfileSchema.parse(put)).toEqual(put);
        expect(removeChange(put, added.id)).toEqual(profile);
        expect(removeAllChanges(put).scenarios[0]?.changes).toEqual([]);
        expect(profile).toEqual(before);
      }),
    );
  });

  it('leaves Net worth, Debts and Equity alone, also when a savings Account replaces the pot', () => {
    fc.assert(
      fc.property(
        arbitraryProfile,
        fc.constantFrom('savings' as const, 'brokerage' as const),
        (profile, type) => {
          fc.pre(profile.accounts.length < 20);
          const added = addAccountToScenario(
            profile,
            {
              id: testId(701),
              name: 'New account',
              type,
              balance: cents(0),
              monthlyContribution: cents(5_000),
              // A new savings Account is all cash, like the pot it can replace (EC-17).
              allocation: { stocksBps: 0, bondsBps: 0, cashBps: 10_000 },
            },
            ids,
          );
          const project = (p: FinancialProfile) => {
            const result = projectBaseline(
              { profile: p, horizonPeriods: 24, seed: 7 },
              taxYear2026,
              varying,
            );
            return {
              equity: result.equity,
              rows: result.rows.nominal.map(({ netWorth, debts }) => ({ netWorth, debts })),
            };
          };
          // A profile that already has 50 Changes can't take another.
          fc.pre((profile.scenarios[0]?.changes.length ?? 0) < 50);
          expect(project(FinancialProfileSchema.parse(added))).toEqual(project(profile));
        },
      ),
      { numRuns: 50 },
    );
  });
});
