import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { putChange } from '@/db/changeScenario';
import { ItemFormFrame } from '@/features/items/ItemFormFrame';
import { useSaveItem } from '@/features/items/useSaveItem';
import {
  amountFormSchema,
  amountFormValues,
  type AmountChangeKind,
  type AmountFormValues,
} from '@/features/scenarios/changeForms';
import { contributionSaveProblem } from '@/features/scenarios/contributionProblem';
import { StartFields } from '@/features/scenarios/StartFields';
import { useRemoveChange } from '@/features/scenarios/useRemoveChange';
import { formatCents } from '@/lib/format';
import type { FinancialProfile } from '@/schemas/profile';
import type { Change } from '@/schemas/scenario';
import { DollarField } from '@/ui/dollar-field';
import { SelectField } from '@/ui/select-field';

const TEXTS = {
  'expense-amount': {
    add: 'Change an expense',
    edit: 'New amount for',
    label: 'Expense',
    placeholder: 'Choose an expense',
  },
  'contribution-amount': {
    add: 'Change a contribution',
    edit: 'New contribution to',
    label: 'Account',
    placeholder: 'Choose an account',
  },
};

/** The Expenses or Accounts to choose from, with their current amounts. */
function targetsOf(kind: AmountChangeKind, { expenses, accounts }: FinancialProfile) {
  return kind === 'expense-amount'
    ? expenses.map(({ id, name, monthlyAmount }) => ({ id, name, current: monthlyAmount }))
    : accounts.map(({ id, name, monthlyContribution }) => ({
        id,
        name,
        current: monthlyContribution,
      }));
}

/** Adds or edits a new monthly amount for an Expense, or a new contribution (AC-14). */
export function AmountChangeForm({
  profile,
  kind,
  change,
  targetId,
  first = [],
  onClose,
  onSaved,
}: {
  profile: FinancialProfile;
  kind: AmountChangeKind;
  /** The Change to edit. Missing when adding one. */
  change?: Exclude<Change, { kind: 'extra-payment' }> | undefined;
  /** The item a new one starts with. */
  targetId?: string | undefined;
  /** Items to offer first. */
  first?: readonly string[] | undefined;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { startMonth } = profile;
  const [id] = useState(() => change?.id ?? crypto.randomUUID());
  const [scenarioId] = useState(() => crypto.randomUUID());
  const targets = targetsOf(kind, profile).toSorted(
    (a, b) => Number(first.includes(b.id)) - Number(first.includes(a.id)),
  );
  const onlyId = targets.length === 1 ? targets[0]?.id : undefined;
  const form = useForm<AmountFormValues, unknown, Change>({
    resolver: zodResolver(amountFormSchema(kind, id, startMonth)),
    defaultValues: amountFormValues(startMonth, change, targetId ?? onlyId),
  });
  const { register, control, formState, getValues, setError } = form;
  const { errors } = formState;
  const frame = useSaveItem(
    form,
    (current, saved) => putChange(current, saved, scenarioId),
    onSaved,
    (edited) => {
      const reason =
        kind === 'contribution-amount'
          ? contributionSaveProblem(edited, getValues('targetId'))
          : null;
      if (reason !== null) {
        setError('amount', { type: 'custom', message: reason });
      }
      return reason;
    },
  );
  const removal = useRemoveChange(id, onSaved);
  const [chosenId, start] = useWatch({ control, name: ['targetId', 'start'] });
  const chosen = targets.find((target) => target.id === chosenId);
  const text = TEXTS[kind];
  // What is already said at the amount isn't said again below.
  const problem = frame.problem === errors.amount?.message ? null : frame.problem;

  return (
    <ItemFormFrame
      title={change ? `${text.edit} ${chosen?.name ?? ''}` : text.add}
      onClose={onClose}
      onRemoveNow={change ? removal.remove : undefined}
      {...frame}
      problem={problem ?? removal.problem}
    >
      {change ? null : (
        <SelectField
          label={text.label}
          placeholder={text.placeholder}
          options={targets.map((target) => ({ value: target.id, label: target.name }))}
          registration={register('targetId')}
          error={errors.targetId}
        />
      )}
      {chosen ? <p className="tabular-nums">Now {formatCents(chosen.current)} a month</p> : null}
      <DollarField
        label="New monthly amount"
        registration={register('amount')}
        error={errors.amount}
      />
      <StartFields
        startMonth={startMonth}
        isLater={start === 'later'}
        start={register('start')}
        month={register('startMonth')}
        year={register('startYear')}
        error={errors.startYear}
      />
    </ItemFormFrame>
  );
}
