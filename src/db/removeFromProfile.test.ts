import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  removeAccount,
  removeAsset,
  removeDebt,
  removeEarner,
  removeExpense,
  removeOtherIncome,
} from '@/db/removeFromProfile';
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

describe('removing the SpareCashAccount (spec 007, AC-27)', () => {
  const choosing = (spareCashAccountId: string) =>
    FinancialProfileSchema.parse({
      ...sampleProfile,
      assumptions: { ...sampleProfile.assumptions, spareCashAccountId },
    });

  it.each([
    ['removeAccount', (profile: FinancialProfile, id: string) => removeAccount(profile, id)],
    ['removeEarner', (profile: FinancialProfile) => removeEarner(profile, sampleIds.you, 'remove')],
  ])('%s drops the choice together with that Account', (_name, remove) => {
    const result = remove(choosing(sampleIds.account401k), sampleIds.account401k);
    expect(result.assumptions).toStrictEqual(sampleProfile.assumptions);
  });

  it('keeps a choice of another Account', () => {
    const profile = choosing(sampleIds.rothIra);
    for (const result of [
      removeAccount(profile, sampleIds.hsa),
      removeEarner(profile, sampleIds.you, 'remove'),
    ]) {
      expect(result.assumptions.spareCashAccountId).toBe(sampleIds.rothIra);
    }
  });
});

describe('removeOtherIncome and removeAsset (spec 006, AC-18)', () => {
  it('removes the OtherIncome, and nothing else', () => {
    const result = removeOtherIncome(sampleProfile, sampleIds.rentalIncome);
    expect(result).toEqual({ ...sampleProfile, otherIncomes: [] });
  });

  it('removes the Asset, and keeps its linked Debt', () => {
    const result = removeAsset(sampleProfile, sampleIds.home);
    expect(result.assets.map(({ id }) => id)).toEqual([sampleIds.car]);
    expect(result).toEqual({ ...sampleProfile, assets: result.assets });
  });

  it.each([
    ['removeOtherIncome', removeOtherIncome, 'otherIncomes'],
    ['removeAsset', removeAsset, 'assets'],
  ] as const)('%s leaves a valid profile, and the input as it was', (_name, remove, list) => {
    expect(remove(sampleProfile, testId(999))).toEqual(sampleProfile);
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
  });
});

describe('removeEarner (spec 006, AC-17, AC-18)', () => {
  const samId = testId(50);
  /** `sampleProfile` with Sam, who has no Accounts of their own. */
  const couple = (samsPay: number) =>
    FinancialProfileSchema.parse({
      ...sampleProfile,
      earners: [
        ...sampleProfile.earners,
        { id: samId, name: 'Sam', grossMonthlyIncome: samsPay, benefitPremiums: 0 },
      ],
      assumptions: { ...sampleProfile.assumptions, filingStatus: 'married-filing-jointly' },
    });
  const profile = couple(300_000);

  it("removes the Earner's Accounts with their Changes, and keeps the FilingStatus", () => {
    const result = removeEarner(profile, sampleIds.you, 'remove');
    expect(result.earners.map(({ id }) => id)).toEqual([samId]);
    // The Roth IRA is not funded from a paycheck.
    expect(result.accounts.map(({ id }) => id)).toEqual([sampleIds.rothIra]);
    expect(changeIds(result)).toEqual([sampleIds.extraPaymentChange, sampleIds.expenseChange]);
    const { earners, accounts, scenarios } = result;
    expect(result).toEqual({ ...profile, earners, accounts, scenarios });
  });

  it('moves the Accounts to the other Earner, and changes only their earnerId', () => {
    const result = removeEarner(profile, sampleIds.you, 'move');
    const accounts = profile.accounts.map((account) =>
      account.earnerId === sampleIds.you ? { ...account, earnerId: samId } : account,
    );
    expect(accounts.filter(({ earnerId }) => earnerId === samId)).toHaveLength(2);
    expect(result).toEqual({ ...profile, earners: profile.earners.slice(1), accounts });
    expect(FinancialProfileSchema.safeParse(result).success).toBe(true);
  });

  it('gives a profile the schema refuses when the other Earner earns too little (EC-8)', () => {
    // The 401(k) and the payroll HSA take 65,000 a month before tax.
    const messages = (samsPay: number) =>
      FinancialProfileSchema.safeParse(
        removeEarner(couple(samsPay), sampleIds.you, 'move'),
      ).error?.issues.map(({ message }) => message) ?? [];
    expect(messages(65_000)).toEqual([]);
    expect(messages(64_999)).toEqual(['Pre-tax deductions cannot be more than gross pay.']);
  });

  it.each(['remove', 'move'] as const)('%s: an unknown id gives an equal profile', (accounts) => {
    expect(removeEarner(profile, testId(999), accounts)).toEqual(profile);
  });

  it('gives a profile the schema refuses when it is the only Earner', () => {
    for (const accounts of ['remove', 'move'] as const) {
      const result = removeEarner(sampleProfile, sampleIds.you, accounts);
      expect(FinancialProfileSchema.safeParse(result).success).toBe(false);
    }
  });

  it('with their Accounts always gives a valid profile without the id (AC-18)', () => {
    fc.assert(
      fc.property(profileArbitrary(), (generated) => {
        fc.pre(generated.earners.length === 2);
        const before = structuredClone(generated);
        for (const { id } of generated.earners) {
          const result = removeEarner(generated, id, 'remove');
          expect(FinancialProfileSchema.parse(result)).toEqual(result);
          expect(result.earners).toHaveLength(1);
          expect(JSON.stringify(result)).not.toContain(id);
        }
        expect(generated).toEqual(before);
      }),
    );
  });
});
