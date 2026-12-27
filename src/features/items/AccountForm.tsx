import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { addItem, replaceItem } from '@/db/putInProfile';
import {
  accountFormSchema,
  accountFormValues,
  ALL_CASH,
  isEmployerPlan,
  isFundedFromPaycheck,
  type AccountFormValues,
} from '@/features/items/accountFormSchema';
import { AllocationFields } from '@/features/items/AllocationFields';
import { EmployerMatchFields } from '@/features/items/EmployerMatchFields';
import { ItemFormFrame } from '@/features/items/ItemFormFrame';
import { useSaveItem, type ItemFormProps } from '@/features/items/useSaveItem';
import { ACCOUNT_TYPE_NAMES } from '@/lib/itemNames';
import { formatMonth } from '@/lib/startMonth';
import { AccountTypeSchema } from '@/schemas/account';
import type { ProfileAccount } from '@/schemas/profileItems';
import { ChoiceField } from '@/ui/choice-field';
import { DollarField } from '@/ui/dollar-field';
import { SelectField } from '@/ui/select-field';
import { TextField } from '@/ui/text-field';

const TYPES = AccountTypeSchema.options;
const TYPE_OPTIONS = TYPES.map((type) => ({ value: type, label: ACCOUNT_TYPE_NAMES[type] }));

const HSA_FUNDING = [
  { value: 'paycheck', label: 'From a paycheck', hint: 'Taken out before tax.' },
  {
    value: 'own',
    label: 'From your own money',
    hint: 'Paid from take-home pay. Finxo leaves out the tax deduction this can bring.',
  },
];

/** Adds or edits an Account. */
export function AccountForm({ item, profile, onClose, onSaved }: ItemFormProps<ProfileAccount>) {
  const [id] = useState(() => item?.id ?? crypto.randomUUID());
  const { earners } = profile;
  const initialValues = accountFormValues(item);
  const form = useForm<AccountFormValues, unknown, ProfileAccount>({
    resolver: zodResolver(
      accountFormSchema(
        id,
        earners.map((earner) => earner.id),
      ),
    ),
    defaultValues: initialValues,
  });
  const { register, control, formState, getValues, setValue } = form;
  const { errors } = formState;
  const frame = useSaveItem(
    form,
    (current, account) =>
      item ? replaceItem(current, 'accounts', account) : addItem(current, 'accounts', account),
    onSaved,
  );

  /** True while "All cash" was selected by the form, not by the user (AC-9). */
  const [isCashFilledIn, setCashFilledIn] = useState(false);
  const onTypeChange = () => {
    const isSavings = getValues('type') === 'savings';
    if (isSavings && getValues('allocation') === '') {
      setValue('allocation', ALL_CASH);
      setCashFilledIn(true);
    } else if (!isSavings && isCashFilledIn) {
      setValue('allocation', '');
      setCashFilledIn(false);
    }
  };

  const values = { ...initialValues, ...useWatch({ control }) };
  const type = TYPES.find((option) => option === values.type);
  return (
    <ItemFormFrame
      title={item ? `Edit ${item.name}` : 'Add account'}
      onClose={onClose}
      removal={item ? { profile, list: 'accounts', item, onRemoved: onSaved } : undefined}
      balancesFrom={profile.startMonth}
      {...frame}
    >
      <SelectField
        label="Type"
        placeholder="Choose a type"
        options={TYPE_OPTIONS}
        registration={register('type', { onChange: onTypeChange })}
        error={errors.type}
      />
      <TextField
        label="Name"
        placeholder={type && ACCOUNT_TYPE_NAMES[type]}
        registration={register('name')}
        error={errors.name}
      />
      {type === 'hsa' ? (
        <ChoiceField
          legend="How is it funded?"
          options={HSA_FUNDING}
          registration={register('hsaFunding')}
          error={errors.hsaFunding}
        />
      ) : null}
      {earners.length > 1 && isFundedFromPaycheck(values) ? (
        <ChoiceField
          legend="Whose paycheck?"
          options={earners.map((earner) => ({ value: earner.id, label: earner.name }))}
          registration={register('earnerId')}
          error={errors.earnerId}
        />
      ) : null}
      <DollarField
        label={`Balance in ${formatMonth(profile.startMonth)}`}
        registration={register('balance')}
        error={errors.balance}
      />
      <DollarField
        label="Monthly contribution"
        hint="What you put in, without any employer match. Finxo doesn't check yearly IRS limits."
        registration={register('monthlyContribution')}
        error={errors.monthlyContribution}
      />
      <AllocationFields
        control={control}
        register={register}
        errors={errors}
        onChoose={() => {
          setCashFilledIn(false);
        }}
      />
      {isEmployerPlan(values.type) ? (
        <EmployerMatchFields control={control} register={register} errors={errors} />
      ) : null}
    </ItemFormFrame>
  );
}
