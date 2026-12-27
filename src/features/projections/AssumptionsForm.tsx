import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';

import { isSpareCashType, spareCashAccount } from '@/engine/scenario/spareCashAccount';
import { ItemFormFrame } from '@/features/items/ItemFormFrame';
import { useSaveItem } from '@/features/items/useSaveItem';
import {
  applyAssumptions,
  assumptionsFormSchema,
  assumptionsFormValues,
  AUTOMATIC,
  type AssumptionsFormResult,
  type AssumptionsFormValues,
} from '@/features/projections/assumptionsFormSchema';
import { SIMULATED_POT_NAME } from '@/lib/itemNames';
import type { FinancialProfile } from '@/schemas/profile';
import { ChoiceField } from '@/ui/choice-field';
import { PercentField } from '@/ui/percent-field';
import { SelectField } from '@/ui/select-field';
import { TextField } from '@/ui/text-field';

/** The sheet that edits the Assumptions (AC-25). Only what the user changed is written. */
export function AssumptionsForm({
  profile,
  onClose,
  onSaved,
}: {
  profile: FinancialProfile;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { accounts, assumptions, startMonth } = profile;
  const form = useForm<AssumptionsFormValues, unknown, AssumptionsFormResult>({
    resolver: zodResolver(
      assumptionsFormSchema(
        startMonth,
        accounts.map(({ id }) => id),
      ),
    ),
    defaultValues: assumptionsFormValues(profile),
  });
  // Read while rendering, so that React Hook Form keeps track of them.
  const { errors, dirtyFields } = form.formState;
  const { problem, isDirty, isSubmitting, onSubmit } = useSaveItem(
    form,
    (current, result) => applyAssumptions(current, result, dirtyFields),
    onSaved,
  );
  const growthKind = useWatch({ control: form.control, name: 'growthKind' });
  // Where "Automatic" leads, whatever is chosen now.
  const automatic = spareCashAccount({
    ...profile,
    assumptions: { ...assumptions, spareCashAccountId: undefined },
  });

  return (
    <ItemFormFrame
      title="Assumptions"
      problem={problem}
      isDirty={isDirty}
      isSubmitting={isSubmitting}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <TextField
        label="Birth year"
        inputMode="numeric"
        registration={form.register('birthYear')}
        error={errors.birthYear}
      />
      <TextField
        label="Target age"
        hint="For example the age at which you'd like to stop working."
        inputMode="numeric"
        registration={form.register('targetAge')}
        error={errors.targetAge}
      />
      <PercentField
        label="Inflation"
        hint="How much prices rise in a year."
        registration={form.register('inflation')}
        error={errors.inflation}
      />
      <ChoiceField
        legend="Growth of pay and contributions"
        options={[
          { value: 'inflation', label: 'Same as inflation' },
          { value: 'own', label: 'Set a percentage' },
        ]}
        registration={form.register('growthKind')}
      />
      {growthKind === 'own' ? (
        <PercentField
          label="Yearly growth"
          registration={form.register('growthRate')}
          error={errors.growthRate}
        />
      ) : null}
      <SelectField
        label="Where spare cash goes"
        hint="Where should money left over each month go? Only savings and brokerage accounts can be chosen, because others have yearly limits."
        options={[
          { value: AUTOMATIC, label: `Automatic: ${automatic?.name ?? SIMULATED_POT_NAME}` },
          ...accounts
            .filter(({ type }) => isSpareCashType(type))
            .map(({ id, name }) => ({ value: id, label: name })),
        ]}
        registration={form.register('spareCash')}
      />
    </ItemFormFrame>
  );
}
