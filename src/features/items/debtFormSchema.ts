import { z } from 'zod';

import { addItem, replaceItem } from '@/db/putInProfile';
import { expenseWithoutPayment } from '@/engine/cashflow/expenseWithoutPayment';
import { firstDebtPayment } from '@/engine/cashflow/firstDebtPayment';
import { centsToDollarString } from '@/engine/money';
import { choiceInput, fieldReader, optionalNameInput } from '@/features/items/inputs';
import { dollarInput } from '@/lib/dollarInput';
import { DEBT_TYPE_NAMES, debtTypeOf, type DebtType } from '@/lib/itemNames';
import { bpsToPercentString } from '@/lib/percent';
import { percentInput } from '@/lib/percentInput';
import { AprBpsSchema, LoanTypeSchema } from '@/schemas/debt';
import { MAX_HORIZON_PERIODS } from '@/schemas/period';
import type { FinancialProfile } from '@/schemas/profile';
import { ProfileDebtSchema, type ProfileDebt } from '@/schemas/profileItems';

/**
 * The Debt form. A field that doesn't apply to the chosen type keeps what was typed, but is neither
 * checked nor stored (EC-15). So every field is a plain string here, and `readDebt` decides which
 * ones count.
 */
const DebtFieldsSchema = z.object({
  type: z.string(),
  name: z.string(),
  balance: z.string(),
  apr: z.string(),
  /** Of a card: `minimum` or `fixed`, and the fixed amount. */
  cardPlan: z.string(),
  cardPayment: z.string(),
  /** Of a loan: `term` or `payment`, and the value of either. */
  loanTerms: z.string(),
  months: z.string(),
  loanPayment: z.string(),
  /** Of a new mortgage: the id of the Expense that already holds it, or `SEPARATE_FROM_HOUSING`. */
  housing: z.string(),
});
export type DebtFormValues = z.infer<typeof DebtFieldsSchema>;

/** The answer "No, it's separate". No Expense has this id. */
export const SEPARATE_FROM_HOUSING = 'separate';

const DebtTypeSchema: z.ZodType<DebtType> = z.enum(['credit-card', ...LoanTypeSchema.options]);
const CardPlanSchema = z.enum(['minimum', 'fixed']);
const LoanTermsSchema = z.enum(['term', 'payment']);

const monthsInput = z.string().transform((value, ctx) => {
  const digits = /^\d+$/.exec(value.trim());
  const months = Number(digits?.[0] ?? 0);
  if (months < 1 || months > MAX_HORIZON_PERIODS) {
    ctx.addIssue({
      code: 'custom',
      message: 'Enter whole months from 1 to 600. 30 years is 360.',
    });
    return z.NEVER;
  }
  return months;
});

/** Where the form shows a problem that `ProfileDebtSchema` finds. */
const FIELD_OF_PATH: Record<string, keyof DebtFormValues> = {
  name: 'name',
  balance: 'balance',
  aprBps: 'apr',
  'paymentPlan.monthlyPayment': 'cardPayment',
  'paymentTerms.monthlyPayment': 'loanPayment',
};

/** Reads the fields that apply to the chosen type. Reports problems to `ctx`, and then gives `null`. */
function readDebt(id: string, values: DebtFormValues, ctx: z.RefinementCtx): ProfileDebt | null {
  const { read, hasProblems } = fieldReader(ctx);
  const type = read('type', values.type, choiceInput(DebtTypeSchema));
  const name = read('name', values.name, optionalNameInput);
  const balance = read('balance', values.balance, dollarInput);
  const aprBps = read(
    'apr',
    values.apr,
    percentInput(AprBpsSchema, 'Enter an APR from 0 to 99.99, like 24.99.'),
  );
  if (type === undefined) {
    return null;
  }

  const common = { id, name: name === '' ? DEBT_TYPE_NAMES[type] : name, balance, aprBps };
  let debt: unknown;
  if (type === 'credit-card') {
    const kind = read('cardPlan', values.cardPlan, choiceInput(CardPlanSchema));
    const paymentPlan =
      kind === 'fixed'
        ? { kind, monthlyPayment: read('cardPayment', values.cardPayment, dollarInput) }
        : { kind };
    debt = { ...common, form: 'revolving', paymentPlan };
  } else {
    const kind = read('loanTerms', values.loanTerms, choiceInput(LoanTermsSchema));
    const paymentTerms =
      kind === 'payment'
        ? { kind, monthlyPayment: read('loanPayment', values.loanPayment, dollarInput) }
        : { kind, remainingTermMonths: kind && read('months', values.months, monthsInput) };
    debt = { ...common, form: 'amortized', loanType: type, paymentTerms };
  }
  if (hasProblems()) {
    return null;
  }

  const parsed = ProfileDebtSchema.safeParse(debt);
  if (!parsed.success) {
    for (const { path, message } of parsed.error.issues) {
      const field = FIELD_OF_PATH[path.join('.')] ?? 'type';
      ctx.addIssue({ code: 'custom', message, path: [field] });
    }
    return null;
  }
  return parsed.data;
}

/**
 * Turns the typed strings into a valid Debt with the given id. `housingExpenseIds` are the Expenses
 * that could already hold a new mortgage's payment: with any of them, a mortgage needs an answer
 * (AC-12, AC-13).
 */
export const debtFormSchema = (id: string, housingExpenseIds: readonly string[] = []) =>
  DebtFieldsSchema.transform((values, ctx) => {
    const debt = readDebt(id, values, ctx);
    const { type, housing } = values;
    const asksHousing = type === 'mortgage' && housingExpenseIds.length > 0;
    const isAnswered = housing === SEPARATE_FROM_HOUSING || housingExpenseIds.includes(housing);
    if (asksHousing && !isAnswered) {
      ctx.addIssue({ code: 'custom', message: 'Choose one.', path: ['housing'] });
      return z.NEVER;
    }
    if (debt === null) {
      return z.NEVER;
    }
    const housingExpenseId = asksHousing && housing !== SEPARATE_FROM_HOUSING ? housing : null;
    return { debt, housingExpenseId };
  });
export type DebtFormResult = z.output<ReturnType<typeof debtFormSchema>>;

/**
 * Adds the Debt of the form. If one of the housing Expenses already holds its payment, that Expense
 * is lowered by it in the same step, so the payment isn't counted twice (AC-12).
 */
export function addDebt(
  profile: FinancialProfile,
  { debt, housingExpenseId }: DebtFormResult,
): FinancialProfile {
  // Saving twice replaces the Debt, and must not lower the Expense a second time (EC-11).
  const isNew = !profile.debts.some(({ id }) => id === debt.id);
  const added = addItem(profile, 'debts', debt);
  const housing = added.expenses.find(({ id }) => id === housingExpenseId);
  if (!isNew || !housing) {
    return added;
  }
  const monthlyAmount = expenseWithoutPayment(
    housing.monthlyAmount,
    firstDebtPayment(debt).payment,
  );
  return replaceItem(added, 'expenses', { ...housing, monthlyAmount });
}

/** The Debt that the form describes now, or `null` while its fields aren't valid. */
export function debtFromValues(id: string, values: DebtFormValues): ProfileDebt | null {
  return debtFormSchema(id).safeParse(values).data?.debt ?? null;
}

const EMPTY: DebtFormValues = {
  type: '',
  name: '',
  balance: '',
  apr: '',
  cardPlan: '',
  cardPayment: '',
  loanTerms: '',
  months: '',
  loanPayment: '',
  housing: '',
};

/** The form values of a stored Debt, or an empty form. */
export function debtFormValues(debt?: ProfileDebt): DebtFormValues {
  if (!debt) {
    return EMPTY;
  }
  const common = {
    ...EMPTY,
    type: debtTypeOf(debt),
    name: debt.name,
    balance: centsToDollarString(debt.balance),
    apr: bpsToPercentString(debt.aprBps),
  };
  if (debt.form === 'revolving') {
    const plan = debt.paymentPlan;
    return {
      ...common,
      cardPlan: plan.kind,
      cardPayment: plan.kind === 'fixed' ? centsToDollarString(plan.monthlyPayment) : '',
    };
  }
  const terms = debt.paymentTerms;
  return terms.kind === 'term'
    ? { ...common, loanTerms: terms.kind, months: String(terms.remainingTermMonths) }
    : {
        ...common,
        loanTerms: terms.kind,
        loanPayment: centsToDollarString(terms.monthlyPayment),
      };
}
