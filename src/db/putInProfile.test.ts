import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { addEarner, addItem, replaceItem } from '@/db/putInProfile';
import { cents } from '@/engine/money';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { FinancialProfileSchema } from '@/schemas/profile';
import type { Expense, ProfileEarner } from '@/schemas/profileItems';

const rent: Expense = {
  id: testId(50),
  name: 'Rent',
  category: 'housing',
  monthlyAmount: cents(120_000),
};

describe('addItem', () => {
  it('adds the item at the end, and changes nothing else', () => {
    const before = structuredClone(sampleProfile);
    expect(addItem(sampleProfile, 'expenses', rent)).toEqual({
      ...sampleProfile,
      expenses: [...sampleProfile.expenses, rent],
    });
    expect(sampleProfile).toEqual(before);
  });

  it('leaves one item when the same id is added twice, with the later values (EC-11)', () => {
    const once = addItem(sampleProfile, 'expenses', rent);
    const twice = addItem(once, 'expenses', { ...rent, name: 'New rent' });
    expect(twice.expenses).toEqual([...sampleProfile.expenses, { ...rent, name: 'New rent' }]);
  });
});

describe('replaceItem', () => {
  it('keeps the place in the list and every other item (AC-6)', () => {
    const groceries: Expense = { ...rent, id: sampleIds.groceries, name: 'Food' };
    const [housing, , diningOut] = sampleProfile.expenses;
    const before = structuredClone(sampleProfile);
    expect(replaceItem(sampleProfile, 'expenses', groceries)).toEqual({
      ...sampleProfile,
      expenses: [housing, groceries, diningOut],
    });
    expect(sampleProfile).toEqual(before);
  });

  it('recreates nothing when the item is gone (EC-12)', () => {
    expect(replaceItem(sampleProfile, 'expenses', rent)).toEqual(sampleProfile);
  });

  it('with the same item gives an equal profile, for every list', () => {
    fc.assert(
      fc.property(profileArbitrary(), (profile) => {
        const before = structuredClone(profile);
        for (const earner of profile.earners) {
          expect(replaceItem(profile, 'earners', earner)).toEqual(profile);
        }
        for (const income of profile.otherIncomes) {
          expect(replaceItem(profile, 'otherIncomes', income)).toEqual(profile);
        }
        for (const expense of profile.expenses) {
          expect(replaceItem(profile, 'expenses', expense)).toEqual(profile);
        }
        for (const debt of profile.debts) {
          expect(replaceItem(profile, 'debts', debt)).toEqual(profile);
        }
        for (const account of profile.accounts) {
          expect(replaceItem(profile, 'accounts', account)).toEqual(profile);
        }
        for (const asset of profile.assets) {
          expect(replaceItem(profile, 'assets', asset)).toEqual(profile);
        }
        expect(profile).toEqual(before);
      }),
    );
  });
});

describe('addEarner (AC-11)', () => {
  const sam: ProfileEarner = {
    id: testId(51),
    name: 'Sam',
    grossMonthlyIncome: cents(300_000),
    benefitPremiums: cents(0),
  };

  it('sets married-filing-jointly, and keeps every other Assumption', () => {
    const result = addEarner(sampleProfile, sam);
    expect(result).toEqual({
      ...sampleProfile,
      earners: [...sampleProfile.earners, sam],
      assumptions: { ...sampleProfile.assumptions, filingStatus: 'married-filing-jointly' },
    });
    expect(FinancialProfileSchema.safeParse(result).success).toBe(true);
  });

  it('adds the Earner once, also when it is saved twice (EC-11)', () => {
    const once = addEarner(sampleProfile, sam);
    expect(addEarner(once, sam)).toEqual(once);
  });
});
