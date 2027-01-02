import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { putChange } from '@/db/changeScenario';
import { ItemFormFrame } from '@/features/items/ItemFormFrame';
import { useSaveItem } from '@/features/items/useSaveItem';
import {
  extraPaymentFormSchema,
  extraPaymentFormValues,
  type ExtraPaymentFormValues,
} from '@/features/scenarios/changeForms';
import { MonthFields, StartFields } from '@/features/scenarios/StartFields';
import { useRemoveChange } from '@/features/scenarios/useRemoveChange';
import type { FinancialProfile } from '@/schemas/profile';
import type { Change } from '@/schemas/scenario';
import { ChoiceField } from '@/ui/choice-field';
import { DollarField } from '@/ui/dollar-field';
import { SelectField } from '@/ui/select-field';

const FREQUENCIES = [
  { value: 'monthly', label: 'Every month' },
  { value: 'once', label: 'One time' },
];
const ENDS = [
  { value: 'payoff', label: 'Until the debt is paid off' },
  { value: 'month', label: 'Until a month' },
];

/** Adds or edits an ExtraPayment (AC-14). */
export function ExtraPaymentForm({
  profile,
  change,
  debtId,
  onClose,
  onSaved,
}: {
  profile: FinancialProfile;
  /** The Change to edit. Missing when adding one. */
  change?: Extract<Change, { kind: 'extra-payment' }> | undefined;
  /** The Debt a new one starts with. */
  debtId?: string | undefined;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { startMonth } = profile;
  // Ids are made when the form opens, so that saving twice can't add it twice.
  const [id] = useState(() => change?.id ?? crypto.randomUUID());
  const [scenarioId] = useState(() => crypto.randomUUID());
  const owed = profile.debts.filter(({ balance }) => balance > 0);
  const onlyDebtId = owed.length === 1 ? owed[0]?.id : undefined;
  const form = useForm<ExtraPaymentFormValues, unknown, Change>({
    resolver: zodResolver(extraPaymentFormSchema(id, startMonth)),
    defaultValues: extraPaymentFormValues(startMonth, change, debtId ?? onlyDebtId),
  });
  const { register, control, formState } = form;
  const { errors } = formState;
  const frame = useSaveItem(
    form,
    (current, saved) => putChange(current, saved, scenarioId),
    onSaved,
  );
  const removal = useRemoveChange(id, onSaved);
  const [frequency, start, end] = useWatch({ control, name: ['frequency', 'start', 'end'] });
  const name = profile.debts.find((debt) => debt.id === change?.debtId)?.name ?? '';

  return (
    <ItemFormFrame
      title={change ? `Extra payment on ${name}` : 'Pay extra on a debt'}
      onClose={onClose}
      onRemoveNow={change ? removal.remove : undefined}
      {...frame}
      problem={frame.problem ?? removal.problem}
    >
      {change ? null : (
        <SelectField
          label="Debt"
          placeholder="Choose a debt"
          options={owed.map((debt) => ({ value: debt.id, label: debt.name }))}
          registration={register('debtId')}
          error={errors.debtId}
        />
      )}
      <DollarField
        label="Amount"
        hint="It goes to what you owe, on top of the regular payment. The regular payment stays the same."
        registration={register('amount')}
        error={errors.amount}
      />
      <ChoiceField legend="How often?" options={FREQUENCIES} registration={register('frequency')} />
      <StartFields
        startMonth={startMonth}
        isLater={start === 'later'}
        start={register('start')}
        month={register('startMonth')}
        year={register('startYear')}
        error={errors.startYear}
      />
      {frequency === 'once' ? null : (
        <>
          <ChoiceField legend="End" options={ENDS} registration={register('end')} />
          {end === 'month' ? (
            <MonthFields
              name="Last"
              month={register('endMonth')}
              year={register('endYear')}
              error={errors.endYear}
            />
          ) : null}
        </>
      )}
    </ItemFormFrame>
  );
}
