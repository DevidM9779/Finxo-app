import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { replaceItem } from '@/db/putInProfile';
import { firstDebtPayment } from '@/engine/cashflow/firstDebtPayment';
import { expenseWithoutPayment } from '@/engine/cashflow/expenseWithoutPayment';
import type { Cents } from '@/engine/money';
import {
  addDebt,
  debtFormSchema,
  debtFormValues,
  debtFromValues,
  SEPARATE_FROM_HOUSING,
  type DebtFormResult,
  type DebtFormValues,
} from '@/features/items/debtFormSchema';
import { ItemFormFrame } from '@/features/items/ItemFormFrame';
import { useSaveItem, type ItemFormProps } from '@/features/items/useSaveItem';
import { formatCents } from '@/lib/format';
import { DEBT_TYPE_NAMES, type DebtType } from '@/lib/itemNames';
import { formatMonth } from '@/lib/startMonth';
import type { ProfileDebt } from '@/schemas/profileItems';
import { ChoiceField } from '@/ui/choice-field';
import { DollarField } from '@/ui/dollar-field';
import { PercentField } from '@/ui/percent-field';
import { SelectField } from '@/ui/select-field';
import { TextField } from '@/ui/text-field';

const TYPES: readonly DebtType[] = ['credit-card', 'mortgage', 'auto', 'student'];
const TYPE_OPTIONS = TYPES.map((type) => ({ value: type, label: DEBT_TYPE_NAMES[type] }));

const CARD_PLANS = [
  {
    value: 'minimum',
    label: 'Minimum payment',
    hint: "Finxo estimates it: this month's interest plus 1% of the balance, at least $25.",
  },
  { value: 'fixed', label: 'Fixed amount' },
];

const LOAN_TERMS = [
  {
    value: 'term',
    label: 'Months left',
    hint: 'Finxo estimates the payment from it. 25 years is 300 months.',
  },
  {
    value: 'payment',
    label: 'Monthly payment',
    hint: 'Principal and interest only, without property tax or insurance.',
  },
];

/** The monthly payment of a Debt, or `null` when an amount is too large for the engine (EC-9). */
function paymentOf(debt: ProfileDebt): Cents | null {
  try {
    return firstDebtPayment(debt).payment;
  } catch (error) {
    if (error instanceof RangeError) {
      return null;
    }
    throw error;
  }
}

/** Adds or edits a Debt. */
export function DebtForm({ item, profile, onClose, onSaved }: ItemFormProps<ProfileDebt>) {
  const [id] = useState(() => item?.id ?? crypto.randomUUID());
  // Only a new mortgage can already be counted in housing without Finxo knowing (AC-13).
  const housingExpenses = item
    ? []
    : profile.expenses.filter(
        ({ category, monthlyAmount }) => category === 'housing' && monthlyAmount > 0,
      );
  const initialValues = debtFormValues(item);
  const form = useForm<DebtFormValues, unknown, DebtFormResult>({
    resolver: zodResolver(
      debtFormSchema(
        id,
        housingExpenses.map((expense) => expense.id),
      ),
    ),
    defaultValues: initialValues,
  });
  const { register, control, formState } = form;
  const { errors } = formState;
  const frame = useSaveItem(
    form,
    (current, result) =>
      item ? replaceItem(current, 'debts', result.debt) : addDebt(current, result),
    onSaved,
  );

  const values = { ...initialValues, ...useWatch({ control }) };
  const type = TYPES.find((option) => option === values.type);
  return (
    <ItemFormFrame
      title={item ? `Edit ${item.name}` : 'Add debt'}
      onClose={onClose}
      removal={item ? { profile, list: 'debts', item, onRemoved: onSaved } : undefined}
      balancesFrom={profile.startMonth}
      {...frame}
    >
      <SelectField
        label="Type"
        placeholder="Choose a type"
        options={TYPE_OPTIONS}
        registration={register('type')}
        error={errors.type}
      />
      <TextField
        label="Name"
        placeholder={type && DEBT_TYPE_NAMES[type]}
        registration={register('name')}
        error={errors.name}
      />
      <DollarField
        label={`Balance in ${formatMonth(profile.startMonth)}`}
        registration={register('balance')}
        error={errors.balance}
      />
      <PercentField
        label="APR"
        hint="The yearly interest rate on your statement."
        registration={register('apr')}
        error={errors.apr}
      />
      {type === 'credit-card' ? (
        <>
          <ChoiceField
            key="card"
            legend="Payment"
            options={CARD_PLANS}
            registration={register('cardPlan')}
            error={errors.cardPlan}
          />
          {values.cardPlan === 'fixed' ? (
            <DollarField
              key="card-payment"
              label="Amount a month"
              registration={register('cardPayment')}
              error={errors.cardPayment}
            />
          ) : null}
        </>
      ) : null}
      {type !== undefined && type !== 'credit-card' ? (
        <>
          <ChoiceField
            key="loan"
            legend="Payment"
            options={LOAN_TERMS}
            registration={register('loanTerms')}
            error={errors.loanTerms}
          />
          {values.loanTerms === 'term' ? (
            <TextField
              label="Number of months"
              inputMode="numeric"
              registration={register('months')}
              error={errors.months}
            />
          ) : null}
          {values.loanTerms === 'payment' ? (
            <DollarField
              key="loan-payment"
              label="Amount a month"
              registration={register('loanPayment')}
              error={errors.loanPayment}
            />
          ) : null}
        </>
      ) : null}
      {type === 'mortgage' && housingExpenses.length > 0 ? (
        <>
          <ChoiceField
            legend="Is this payment already in one of your housing expenses?"
            options={[
              ...housingExpenses.map((expense) => ({
                value: expense.id,
                label: `Yes, in ${expense.name} (${formatCents(expense.monthlyAmount)})`,
              })),
              { value: SEPARATE_FROM_HOUSING, label: "No, it's separate" },
            ]}
            registration={register('housing')}
            error={errors.housing}
          />
          <HousingChange
            debt={debtFromValues(id, values)}
            expense={housingExpenses.find((expense) => expense.id === values.housing)}
          />
        </>
      ) : null}
    </ItemFormFrame>
  );
}

/** What Save does to the housing Expense that already holds the payment (AC-12). */
function HousingChange({
  debt,
  expense,
}: {
  debt: ProfileDebt | null;
  expense: { name: string; monthlyAmount: Cents } | undefined;
}) {
  const payment = debt && paymentOf(debt);
  if (!expense || payment === null) {
    return null;
  }
  const { name, monthlyAmount } = expense;
  return (
    <p className="text-sm">
      {name} changes from {formatCents(monthlyAmount)} to{' '}
      {formatCents(expenseWithoutPayment(monthlyAmount, payment))}.
    </p>
  );
}
