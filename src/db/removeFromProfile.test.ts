import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { removeAccount, removeDebt, removeExpense } from '@/db/removeFromProfile';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

/** The ids of every Change in the profile. */
const changeIds = ({ scenarios }: FinancialProfile) =>
  scenarios.flatMap(({ changes }) => changes.map(({ id }) => id));

describe('removeDebt (AC-18)', () => {
  const result = removeDebt(sampleProfile, sampleIds.homeLoan);

  it('removes the Debt and its Changes', () => {
    expect(result.debts.map(({ id }) => id)).toEqual([sampleIds.creditCard]);
    expect(changeIds(result)).toEqual([sampleIds.expenseChange, sampleIds.contributionChange]);
  });

  it('keeps the Asset it financed, without the link', () => {
    expect(result.assets).toStrictEqual([
      { id: sampleIds.home, name: 'Home', marketValue: 32_500_000 },
      { id: sampleIds.car, name: 'Car', marketValue: 1_800_000 },
    ]);
  });

  it('changes nothing else', () => {
    const { debts, assets, scenarios } = result;
    expect(result).toEqual({ ...sampleProfile, debts, assets, scenarios });
  });

  it('keeps the link of an Asset that another Debt financed', () => {
    expect(removeDebt(sampleProfile, sampleIds.creditCard).assets).toEqual(sampleProfile.assets);
  });
});

describe('removeExpense (AC-18)', () => {
  it('removes the Expense and its Changes, and nothing else', () => {
    const result = removeExpense(sampleProfile, sampleIds.diningOut);
    expect(result.expenses.map(({ id }) => id)).toEqual([sampleIds.housing, sampleIds.groceries]);
    expect(changeIds(result)).toEqual([sampleIds.extraPaymentChange, sampleIds.contributionChange]);
    const { expenses, scenarios } = result;
    expect(result).toEqual({ ...sampleProfile, expenses, scenarios });
  });
});

describe('removeAccount (AC-18)', () => {
  it('removes the Account and its Changes, and nothing else', () => {
    const result = removeAccount(sampleProfile, sampleIds.account401k);
    expect(result.accounts.map(({ id }) => id)).toEqual([sampleIds.hsa, sampleIds.rothIra]);
    expect(changeIds(result)).toEqual([sampleIds.extraPaymentChange, sampleIds.expenseChange]);
    const { accounts, scenarios } = result;
    expect(result).toEqual({ ...sampleProfile, accounts, scenarios });
  });
});

describe('every removal', () => {
  const removals = [
    { name: 'removeDebt', remove: removeDebt, list: 'debts' },
    { name: 'removeExpense', remove: removeExpense, list: 'expenses' },
    { name: 'removeAccount', remove: removeAccount, list: 'accounts' },
  ] as const;

  it.each(removals)('$name gives an equal profile for an unknown id (EC-16)', ({ remove }) => {
    expect(remove(sampleProfile, testId(999))).toEqual(sampleProfile);
  });

  it.each(removals)('$name ignores the id of another kind of item (EC-16)', ({ remove, list }) => {
    const others = removals.filter((removal) => removal.list !== list);
    for (const { id } of others.flatMap((other) => [...sampleProfile[other.list]])) {
      expect(remove(sampleProfile, id)).toEqual(sampleProfile);
    }
  });

  it('keeps a Scenario that has no Changes left (EC-16)', () => {
    const [scenario] = sampleProfile.scenarios;
    const onlyChange = scenario?.changes.filter(({ id }) => id === sampleIds.expenseChange);
    const profile = FinancialProfileSchema.parse({
      ...sampleProfile,
      scenarios: [{ ...scenario, changes: onlyChange }],
    });
    expect(changeIds(profile)).toEqual([sampleIds.expenseChange]);
    expect(removeExpense(profile, sampleIds.diningOut).scenarios).toEqual([
      { id: sampleIds.scenario, name: 'Debt-free sooner', changes: [] },
    ]);
  });

  it.each(removals)(
    '$name leaves a valid profile without the id, and the input as it was (AC-18)',
    ({ remove, list }) => {
      fc.assert(
        fc.property(profileArbitrary(), (profile) => {
          const before = structuredClone(profile);
          for (const { id } of profile[list]) {
            const result = remove(profile, id);
            expect(FinancialProfileSchema.parse(result)).toEqual(result);
            expect(result[list]).toHaveLength(profile[list].length - 1);
            expect(JSON.stringify(result)).not.toContain(id);
          }
          expect(profile).toEqual(before);
        }),
      );
    },
  );
});
