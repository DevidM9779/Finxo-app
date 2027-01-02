import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { addAccountToScenario } from '@/db/changeScenario';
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
import { contributionSaveProblem } from '@/features/scenarios/contributionProblem';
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
export function AccountForm({
  item,
  profile,
  onClose,
  onSaved,
  forScenario = false,
}: ItemFormProps<ProfileAccount> & {
  /** "Add an account" of a Scenario: no balance, and the contribution becomes a Change (AC-16). */
  forScenario?: boolean;
}) {
  const [id] = useState(() => item?.id ?? crypto.randomUUID());
  const [scenarioIds] = useState(() => ({
    changeId: crypto.randomUUID(),
    scenarioId: crypto.randomUUID(),
  }));
  const { earners } = profile;
  const initialValues = accountFormValues(item);
  const form = useForm<AccountFormValues, unknown, ProfileAccount>({
    resolver: zodResolver(
      accountFormSchema(
        id,
        earners.map((earner) => earner.id),
        { forScenario },
      ),
    ),
    defaultValues: initialValues,
  });
  const { register, control, formState, getValues, setValue, setError } = form;
  const { errors } = formState;
  const frame = useSaveItem(
    form,
    (current, account) => {
      if (forScenario) {
        return addAccountToScenario(current, account, scenarioIds);
      }
      return item
        ? replaceItem(current, 'accounts', account)
        : addItem(current, 'accounts', account);
    },
    onSaved,
    forScenario
      ? (edited) => {
          const reason = contributionSaveProblem(edited, id);
          if (reason !== null) {
            setError('monthlyContribution', { type: 'custom', message: reason });
          }
          return reason;
        }
      : undefined,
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
      title={item ? `Edit ${item.name}` : forScenario ? 'Add an account' : 'Add account'}
      onClose={onClose}
      removal={item ? { profile, list: 'accounts', item, onRemoved: onSaved } : undefined}
      balancesFrom={forScenario ? undefined : profile.startMonth}
      {...frame}
      // What is already said at the contribution isn't said again below.
      problem={frame.problem === errors.monthlyContribution?.message ? null : frame.problem}
    >
      {forScenario ? (
        <p className="text-sm text-muted-foreground">
          It is also added to Your numbers with a balance of $0.00, so your future without changes
          stays the same.
        </p>
      ) : null}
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
      {forScenario ? null : (
        <DollarField
          label={`Balance in ${formatMonth(profile.startMonth)}`}
          registration={register('balance')}
          error={errors.balance}
        />
      )}
      <DollarField
        label="Monthly contribution"
        hint="What you put in, without any employer match. Finxo doesn't check yearly IRS limits."
        registration={register('monthlyContribution')}
        error={errors.monthlyContribution}
      />
      {forScenario && values.type === 'savings' ? (
        <p className="text-sm">Counted as all cash. You can change that in Your numbers.</p>
      ) : (
        <AllocationFields
          control={control}
          register={register}
          errors={errors}
          onChoose={() => {
            setCashFilledIn(false);
          }}
        />
      )}
      {isEmployerPlan(values.type) ? (
        <EmployerMatchFields control={control} register={register} errors={errors} />
      ) : null}
    </ItemFormFrame>
  );
}
