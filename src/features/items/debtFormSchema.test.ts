import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  debtFormSchema,
  debtFormValues,
  debtFromValues,
  SEPARATE_FROM_HOUSING,
  type DebtFormValues,
} from '@/features/items/debtFormSchema';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { profileArbitrary } from '@/schemas/__fixtures__/profileArbitrary';
import { ProfileDebtSchema } from '@/schemas/profileItems';

const id = testId(50);

const mortgage: DebtFormValues = {
  ...debtFormValues(),
  type: 'mortgage',
  balance: '200,000',
  apr: '6',
  loanTerms: 'term',
  months: '360',
};
const card: DebtFormValues = {
  ...debtFormValues(),
  type: 'credit-card',
  balance: '5000',
  apr: '24',
  cardPlan: 'fixed',
  cardPayment: '300',
};

const parse = (values: DebtFormValues) => debtFormSchema(id).parse(values).debt;

/** Every problem as "field: message", or `[]` when the values are accepted. */
const problems = (values: DebtFormValues, housingExpenseIds: string[] = []) =>
  debtFormSchema(id, housingExpenseIds)
    .safeParse(values)
    .error?.issues.map(({ path, message }) => `${path.join('.')}: ${message}`) ?? [];

describe('Debt → form → Debt (AC-6)', () => {
  it('gives back every Debt unchanged', () => {
    fc.assert(
      fc.property(profileArbitrary(), ({ debts }) => {
        // Parsed, like every stored Debt: fast-check's own objects have no prototype.
        for (const debt of debts.map((generated) => ProfileDebtSchema.parse(generated))) {
          const parsed = debtFormSchema(debt.id).parse(debtFormValues(debt));
          expect(parsed).toStrictEqual({ debt, housingExpenseId: null });
        }
      }),
    );
  });
});

describe('a new Debt', () => {
  it('starts empty, and says what is missing (AC-4)', () => {
    expect(Object.values(debtFormValues()).every((value) => value === '')).toBe(true);
    const missing = [
      'balance: Enter an amount (it can be 0).',
      'apr: Enter an APR from 0 to 99.99, like 24.99.',
    ];
    expect(problems(debtFormValues())).toEqual(['type: Choose one.', ...missing]);
    expect(problems({ ...debtFormValues(), type: 'credit-card' })).toEqual([
      ...missing,
      'cardPlan: Choose one.',
    ]);
    expect(problems({ ...debtFormValues(), type: 'auto' })).toEqual([
      ...missing,
      'loanTerms: Choose one.',
    ]);
  });

  it('is a loan or a card', () => {
    expect(parse(mortgage)).toStrictEqual({
      id,
      name: 'Mortgage',
      form: 'amortized',
      loanType: 'mortgage',
      balance: 20_000_000,
      aprBps: 600,
      paymentTerms: { kind: 'term', remainingTermMonths: 360 },
    });
    expect(parse(card)).toStrictEqual({
      id,
      name: 'Credit card',
      form: 'revolving',
      balance: 500_000,
      aprBps: 2_400,
      paymentPlan: { kind: 'fixed', monthlyPayment: 30_000 },
    });
  });

  it.each([
    ['credit-card', 'Credit card'],
    ['mortgage', 'Mortgage'],
    ['auto', 'Auto loan'],
    ['student', 'Student loan'],
  ])('an empty name of a %s is stored as "%s" (AC-7)', (type, name) => {
    const values = { ...mortgage, type, cardPlan: 'minimum' };
    expect(parse(values).name).toBe(name);
    expect(parse({ ...values, name: ' My loan ' }).name).toBe('My loan');
  });
});

describe('the limits of the fields', () => {
  it.each(['0', '24.99', '99.99'])('accepts an APR of "%s" (EC-2)', (apr) => {
    expect(problems({ ...mortgage, apr })).toEqual([]);
  });

  it.each(['', '-1', '100', '5.125', 'abc'])('refuses an APR of "%s" (EC-2)', (apr) => {
    expect(problems({ ...mortgage, apr })).toEqual([
      'apr: Enter an APR from 0 to 99.99, like 24.99.',
    ]);
  });

  it.each(['1', '600', ' 360 '])('accepts "%s" months (EC-3)', (months) => {
    expect(problems({ ...mortgage, months })).toEqual([]);
  });

  it.each(['', '0', '601', '1.5', '-1', '1e2', 'abc'])('refuses "%s" months (EC-3)', (months) => {
    expect(problems({ ...mortgage, months })).toEqual([
      'months: Enter whole months from 1 to 600. 30 years is 360.',
    ]);
  });

  it("refuses a payment that doesn't cover the interest, on the payment field (EC-4)", () => {
    // The first month's interest is $1,000.00.
    const loan = { ...mortgage, loanTerms: 'payment', loanPayment: '1000' };
    expect(problems(loan)).toEqual([
      "loanPayment: This payment doesn't cover the monthly interest.",
    ]);
    expect(problems({ ...loan, loanPayment: '1000.01' })).toEqual([]);
  });

  it('accepts a loan at 0% with a term (EC-4)', () => {
    expect(parse({ ...mortgage, apr: '0' }).aprBps).toBe(0);
  });

  it('refuses a fixed card payment of 0, and accepts one below the minimum (EC-5)', () => {
    expect(problems({ ...card, cardPayment: '0' })).toEqual([
      'cardPayment: Amount must be more than zero.',
    ]);
    expect(problems({ ...card, cardPayment: '1' })).toEqual([]);
  });

  it('refuses a negative balance', () => {
    expect(problems({ ...mortgage, balance: '-1' })).toEqual([
      'balance: Amount must be zero or more.',
    ]);
  });
});

describe('changing the type (EC-15)', () => {
  it('keeps name, balance and APR of a card that becomes an auto loan, without its plan', () => {
    const stored = sampleProfile.debts.find((debt) => debt.id === sampleIds.creditCard);
    const values = { ...debtFormValues(stored), type: 'auto', loanTerms: 'term', months: '48' };
    expect(parse(values)).toStrictEqual({
      id,
      name: 'Credit card',
      form: 'amortized',
      loanType: 'auto',
      balance: 500_000,
      aprBps: 2_400,
      paymentTerms: { kind: 'term', remainingTermMonths: 48 },
    });
  });

  it('ignores what was typed into a field that no longer applies', () => {
    expect(problems({ ...card, months: 'abc', loanPayment: 'abc' })).toEqual([]);
    expect(problems({ ...card, cardPlan: 'minimum', cardPayment: 'abc' })).toEqual([]);
  });
});

describe('a mortgage that may already be in housing (AC-12)', () => {
  const housing = testId(60);
  const asks = (values: DebtFormValues) => problems(values, [housing]);

  it('needs an answer', () => {
    expect(asks(mortgage)).toEqual(['housing: Choose one.']);
    expect(asks({ ...mortgage, housing: testId(61) })).toEqual(['housing: Choose one.']);
    expect(asks({ ...mortgage, type: 'auto' })).toEqual([]);
  });

  it('gives the chosen Expense, or none', () => {
    const chosen = (answer: string) =>
      debtFormSchema(id, [housing]).parse({ ...mortgage, housing: answer }).housingExpenseId;
    expect(chosen(housing)).toBe(housing);
    expect(chosen(SEPARATE_FROM_HOUSING)).toBeNull();
  });

  it('forgets the answer when the type is no longer a mortgage', () => {
    const values = { ...mortgage, type: 'auto', housing };
    expect(debtFormSchema(id, [housing]).parse(values).housingExpenseId).toBeNull();
  });
});

describe('debtFromValues', () => {
  it('gives the Debt as soon as its own fields are valid, for a preview', () => {
    expect(debtFromValues(id, mortgage)).toEqual(parse(mortgage));
    expect(debtFromValues(id, { ...mortgage, months: '' })).toBeNull();
  });
});
