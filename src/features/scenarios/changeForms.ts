import { z } from 'zod';

import { centsToDollarString, type Cents } from '@/engine/money';
import { addMonths } from '@/engine/startMonth/addMonths';
import { monthsBetween } from '@/engine/startMonth/monthsBetween';
import { fieldReader } from '@/features/items/inputs';
import { dollarInput, positiveDollarInput } from '@/lib/dollarInput';
import { formatMonth } from '@/lib/startMonth';
import { MAX_HORIZON_PERIODS } from '@/schemas/period';
import { ChangeSchema, type Change } from '@/schemas/scenario';

/**
 * The forms of the three kinds of Change. As in the item forms, a field that doesn't apply keeps
 * what was typed, but is neither checked nor stored. A month is a month field ('01' to '12') and a
 * year field, because some desktop browsers don't support `<input type="month">`.
 */

export type AmountChangeKind = Exclude<Change['kind'], 'extra-payment'>;

const ExtraPaymentFieldsSchema = z.object({
  debtId: z.string(),
  amount: z.string(),
  /** `monthly` or `once`. */
  frequency: z.string(),
  /** `now`, from the Start month, or `later`, from the two fields below. */
  start: z.string(),
  startMonth: z.string(),
  startYear: z.string(),
  /** `payoff`, or `month` with the two fields below. Only for a monthly one. */
  end: z.string(),
  endMonth: z.string(),
  endYear: z.string(),
});
export type ExtraPaymentFormValues = z.infer<typeof ExtraPaymentFieldsSchema>;

const AmountFieldsSchema = z.object({
  /** The id of the Expense or Account. */
  targetId: z.string(),
  amount: z.string(),
  start: z.string(),
  startMonth: z.string(),
  startYear: z.string(),
});
export type AmountFormValues = z.infer<typeof AmountFieldsSchema>;

const chosenId = (message: string) => z.string().min(1, { error: message });

/** The months a Change can name: the Start month and the 599 after it (EC-6). */
function rangeMessage(startMonth: string): string {
  const last = addMonths(startMonth, MAX_HORIZON_PERIODS - 1);
  return `Choose a month from ${formatMonth(startMonth)} to ${formatMonth(last)}.`;
}

/** The Period of a month and a year field, or `undefined` after reporting at the year field. */
function readPeriod(
  startMonth: string,
  { month, year }: { month: string; year: string },
  field: string,
  ctx: z.RefinementCtx,
): number | undefined {
  const isMonth = /^(0[1-9]|1[0-2])$/.test(month) && /^\d{4}$/.test(year.trim());
  const period = isMonth ? monthsBetween(startMonth, `${year.trim()}-${month}`) : -1;
  if (period < 0 || period >= MAX_HORIZON_PERIODS) {
    ctx.addIssue({ code: 'custom', message: rangeMessage(startMonth), path: [field] });
    return undefined;
  }
  return period;
}

/** The Period a Change starts in. */
function readStart(
  startMonth: string,
  values: { start: string; startMonth: string; startYear: string },
  ctx: z.RefinementCtx,
): number | undefined {
  return values.start === 'later'
    ? readPeriod(startMonth, { month: values.startMonth, year: values.startYear }, 'startYear', ctx)
    : 0;
}

/** The last check: the Change as the schema knows it. */
function parsedChange(candidate: unknown, ctx: z.RefinementCtx): Change {
  const parsed = ChangeSchema.safeParse(candidate);
  if (!parsed.success) {
    for (const { message } of parsed.error.issues) {
      ctx.addIssue({ code: 'custom', message, path: ['amount'] });
    }
    return z.NEVER;
  }
  return parsed.data;
}

/** Turns the typed strings into an `extra-payment` Change with the given id. */
export const extraPaymentFormSchema = (id: string, startMonth: string) =>
  ExtraPaymentFieldsSchema.transform((values, ctx): Change => {
    const { read, hasProblems } = fieldReader(ctx);
    const debtId = read('debtId', values.debtId, chosenId('Choose a debt.'));
    const amount = read('amount', values.amount, positiveDollarInput);
    const from = readStart(startMonth, values, ctx);
    const isOnce = values.frequency === 'once';
    const hasEnd = !isOnce && values.end === 'month';
    const until = hasEnd
      ? readPeriod(startMonth, { month: values.endMonth, year: values.endYear }, 'endYear', ctx)
      : undefined;
    if (from !== undefined && until !== undefined && until < from) {
      const message = 'The last month must not be before the first month.';
      ctx.addIssue({ code: 'custom', message, path: ['endYear'] });
      return z.NEVER;
    }
    if (hasProblems() || from === undefined || (hasEnd && until === undefined)) {
      return z.NEVER;
    }
    const extraPayment = isOnce
      ? { kind: 'lump-sum', amount, atPeriod: from }
      : {
          kind: 'recurring',
          amount,
          fromPeriod: from,
          ...(until !== undefined && { untilPeriod: until }),
        };
    return parsedChange({ id, kind: 'extra-payment', debtId, extraPayment }, ctx);
  });

const TARGET_MESSAGES: Record<AmountChangeKind, string> = {
  'expense-amount': 'Choose an expense.',
  'contribution-amount': 'Choose an account.',
};

/** Turns the typed strings into a new amount for an Expense, or a new contribution. */
export const amountFormSchema = (kind: AmountChangeKind, id: string, startMonth: string) =>
  AmountFieldsSchema.transform((values, ctx): Change => {
    const { read, hasProblems } = fieldReader(ctx);
    const targetId = read('targetId', values.targetId, chosenId(TARGET_MESSAGES[kind]));
    const amount = read('amount', values.amount, dollarInput);
    const fromPeriod = readStart(startMonth, values, ctx);
    if (hasProblems() || fromPeriod === undefined) {
      return z.NEVER;
    }
    return parsedChange(
      kind === 'expense-amount'
        ? { id, kind, expenseId: targetId, fromPeriod, monthlyAmount: amount }
        : { id, kind, accountId: targetId, fromPeriod, monthlyContribution: amount },
      ctx,
    );
  });

/** The month and year fields of a Period. Both are empty without one. */
function monthFields(startMonth: string, period: number | undefined) {
  if (period === undefined) {
    return { month: '', year: '' };
  }
  const value = addMonths(startMonth, period);
  return { month: value.slice(5), year: value.slice(0, 4) };
}

function startFields(startMonth: string, period: number) {
  const { month, year } = monthFields(startMonth, period === 0 ? undefined : period);
  return { start: period === 0 ? 'now' : 'later', startMonth: month, startYear: year };
}

const dollars = (amount: Cents | undefined) =>
  amount === undefined ? '' : centsToDollarString(amount);

/** The form values of a stored ExtraPayment, or of a new one on `debtId`. */
export function extraPaymentFormValues(
  startMonth: string,
  change?: Extract<Change, { kind: 'extra-payment' }>,
  debtId = '',
): ExtraPaymentFormValues {
  const extra = change?.extraPayment;
  const until = extra?.kind === 'recurring' ? extra.untilPeriod : undefined;
  const from = extra?.kind === 'lump-sum' ? extra.atPeriod : (extra?.fromPeriod ?? 0);
  const end = monthFields(startMonth, until);
  return {
    debtId: change?.debtId ?? debtId,
    amount: dollars(extra?.amount),
    frequency: extra?.kind === 'lump-sum' ? 'once' : 'monthly',
    ...startFields(startMonth, from),
    end: until === undefined ? 'payoff' : 'month',
    endMonth: end.month,
    endYear: end.year,
  };
}

/** The form values of a stored new amount, or of a new one for `targetId`. */
export function amountFormValues(
  startMonth: string,
  change?: Exclude<Change, { kind: 'extra-payment' }>,
  targetId = '',
): AmountFormValues {
  const stored =
    change?.kind === 'expense-amount'
      ? { targetId: change.expenseId, amount: change.monthlyAmount }
      : change && { targetId: change.accountId, amount: change.monthlyContribution };
  return {
    targetId: stored?.targetId ?? targetId,
    amount: dollars(stored?.amount),
    ...startFields(startMonth, change?.fromPeriod ?? 0),
  };
}
