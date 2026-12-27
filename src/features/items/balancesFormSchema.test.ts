import { describe, expect, it } from 'vitest';

import { cents } from '@/engine/money';
import { moveStartMonth } from '@/engine/startMonth/moveStartMonth';
import {
  balancesFormSchema,
  balancesFormValues,
  loanHint,
  updateBalances,
} from '@/features/items/balancesFormSchema';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import { ProfileDebtSchema, type ProfileDebt } from '@/schemas/profileItems';

const loan = (
  paymentTerms:
    { kind: 'term'; remainingTermMonths: number } | { kind: 'payment'; monthlyPayment: number },
  change: { balance?: number; aprBps?: number } = {},
): ProfileDebt =>
  ProfileDebtSchema.parse({
    id: testId(80),
    name: 'Auto loan',
    form: 'amortized',
    loanType: 'auto',
    balance: 1_000_000,
    aprBps: 600,
    paymentTerms,
    ...change,
  });
const withDebt = (debt: ProfileDebt): FinancialProfile => ({
  ...sampleProfile,
  debts: [...sampleProfile.debts, debt],
});

const MARCH = '2027-03';
const typed = (profile: FinancialProfile, change: Record<string, string> = {}) => {
  const { balances } = balancesFormValues(moveStartMonth(profile, MARCH));
  return { balances: { ...balances, ...change } };
};
/** Every problem as "field: message", or `[]` when the values are accepted. */
const problems = (profile: FinancialProfile, change: Record<string, string>) =>
  balancesFormSchema(profile, MARCH)
    .safeParse(typed(profile, change))
    .error?.issues.map(({ path, message }) => `${path.join('.')}: ${message}`) ?? [];

describe('the first values (AC-20, M1)', () => {
  it('estimates loans, and starts everything else with the stored amount', () => {
    expect(typed(sampleProfile).balances).toEqual({
      [sampleIds.homeLoan]: '199399.70',
      [sampleIds.creditCard]: '5000.00',
      [sampleIds.account401k]: '25000.00',
      [sampleIds.hsa]: '3000.00',
      [sampleIds.rothIra]: '5000.00',
      [sampleIds.home]: '325000.00',
      [sampleIds.car]: '18000.00',
    });
  });

  it('turns them into Cents', () => {
    const { balances } = balancesFormSchema(sampleProfile, MARCH).parse(
      typed(sampleProfile, { [sampleIds.car]: '17,250.5' }),
    );
    expect(balances[sampleIds.homeLoan]).toBe(19_939_970);
    expect(balances[sampleIds.car]).toBe(1_725_050);
  });
});

describe('what is refused, next to its field', () => {
  it('needs an amount for every item', () => {
    expect(problems(sampleProfile, { [sampleIds.car]: '', [sampleIds.hsa]: 'abc' })).toEqual([
      `balances.${sampleIds.hsa}: Enter a dollar amount like 1,250 or 1250.50.`,
      `balances.${sampleIds.car}: Enter an amount (it can be 0).`,
    ]);
  });

  it.each([1, 3])(
    'a balance above 0 for a loan whose last month has passed (%i months left, EC-20)',
    (remainingTermMonths) => {
      const profile = withDebt(loan({ kind: 'term', remainingTermMonths }));
      expect(typed(profile).balances[testId(80)]).toBe('0.00');
      expect(problems(profile, {})).toEqual([]);
      expect(problems(profile, { [testId(80)]: '0.01' })).toEqual([
        `balances.${testId(80)}: This loan's term has ended. Enter 0, or change its months left first.`,
      ]);
    },
  );

  it('accepts a balance for a loan with one month left', () => {
    const profile = withDebt(loan({ kind: 'term', remainingTermMonths: 4 }));
    expect(problems(profile, { [testId(80)]: '4,000' })).toEqual([]);
  });

  it("a balance whose interest the loan's payment no longer covers (EC-29)", () => {
    const profile = withDebt(loan({ kind: 'payment', monthlyPayment: 10_000 }));
    expect(problems(profile, { [testId(80)]: '50,000' })).toEqual([
      `balances.${testId(80)}: This payment doesn't cover the monthly interest.`,
    ]);
  });
});

describe('loanHint', () => {
  const hint = (debt: ProfileDebt, to = MARCH) => {
    const moved = moveStartMonth(withDebt(debt), to).debts[2];
    return moved && loanHint(debt, moved, to === MARCH ? 3 : 1);
  };

  it('says that the balance is an estimate, and how many months are left', () => {
    expect(hint(loan({ kind: 'term', remainingTermMonths: 48 }))).toBe(
      'Estimated after 3 payments. Your statement has the exact balance. 45 months left after this update.',
    );
    expect(hint(loan({ kind: 'term', remainingTermMonths: 2 }), '2027-01')).toBe(
      'Estimated after 1 payment. Your statement has the exact balance. 1 month left after this update.',
    );
    expect(hint(loan({ kind: 'payment', monthlyPayment: 60_000 }))).toBe(
      'Estimated after 3 payments. Your statement has the exact balance.',
    );
  });

  it('says when the loan is estimated as paid off', () => {
    const paidOff = 'Estimated as paid off by now. Your statement has the exact balance.';
    expect(hint(loan({ kind: 'term', remainingTermMonths: 2 }))).toBe(paidOff);
    expect(hint(loan({ kind: 'payment', monthlyPayment: 500_000 }))).toBe(paidOff);
  });

  it('has nothing to say about a card, or a loan without a balance', () => {
    const [, card] = sampleProfile.debts;
    expect(card && loanHint(card, card, 3)).toBeUndefined();
    expect(hint(loan({ kind: 'payment', monthlyPayment: 60_000 }, { balance: 0 }))).toBeUndefined();
  });
});

describe('updateBalances (AC-21, EC-25)', () => {
  const balances = {
    [sampleIds.homeLoan]: cents(19_900_000),
    [sampleIds.account401k]: cents(2_700_000),
    [sampleIds.car]: cents(1_700_000),
  };

  it('moves the Start month and stores the balances', () => {
    const updated = FinancialProfileSchema.parse(updateBalances(sampleProfile, MARCH, balances));
    const moved = moveStartMonth(sampleProfile, MARCH);
    expect(updated.startMonth).toBe(MARCH);
    expect(updated.debts[0]).toEqual({
      ...sampleProfile.debts[0],
      balance: 19_900_000,
      paymentTerms: { kind: 'term', remainingTermMonths: 357 },
    });
    expect(updated.accounts.map(({ balance }) => balance)).toEqual([2_700_000, 300_000, 500_000]);
    expect(updated.assets.map(({ marketValue }) => marketValue)).toEqual([32_500_000, 1_700_000]);
    expect(updated.scenarios).toEqual(moved.scenarios);
    const { earners, otherIncomes, expenses, assumptions } = updated;
    expect({ earners, otherIncomes, expenses, assumptions }).toEqual({
      earners: sampleProfile.earners,
      otherIncomes: sampleProfile.otherIncomes,
      expenses: sampleProfile.expenses,
      assumptions: sampleProfile.assumptions,
    });
  });

  it('does not move the terms and Changes a second time', () => {
    const once = updateBalances(sampleProfile, MARCH, balances);
    expect(updateBalances(once, MARCH, balances)).toEqual(once);
  });

  it('ignores a balance whose item is gone', () => {
    const without = { ...sampleProfile, assets: sampleProfile.assets.slice(0, 1) };
    expect(updateBalances(without, MARCH, balances).assets).toEqual(without.assets);
  });
});
