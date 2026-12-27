import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { addEarner, replaceItem } from '@/db/putInProfile';
import { ItemFormFrame } from '@/features/items/ItemFormFrame';
import {
  earnerFormSchema,
  earnerFormValues,
  type EarnerFormValues,
} from '@/features/items/simpleForms';
import { TaxOverridesNote } from '@/features/items/TaxOverridesNote';
import { useSaveItem, type ItemFormProps } from '@/features/items/useSaveItem';
import { FILING_STATUS_NAMES } from '@/lib/itemNames';
import type { ProfileEarner } from '@/schemas/profileItems';
import { DollarField } from '@/ui/dollar-field';
import { TextField } from '@/ui/text-field';

/** Edits an Earner, or adds the second one. */
export function EarnerForm({ item, profile, onClose, onSaved }: ItemFormProps<ProfileEarner>) {
  const [id] = useState(() => item?.id ?? crypto.randomUUID());
  const form = useForm<EarnerFormValues, unknown, ProfileEarner>({
    resolver: zodResolver(earnerFormSchema(id)),
    defaultValues: earnerFormValues(item),
  });
  const { register, formState } = form;
  const { errors } = formState;
  const frame = useSaveItem(
    form,
    (current, earner) =>
      item ? replaceItem(current, 'earners', earner) : addEarner(current, earner),
    onSaved,
  );

  const { filingStatus } = profile.assumptions;
  return (
    <ItemFormFrame
      title={item ? `Edit ${item.name}` : 'Add earner'}
      onClose={onClose}
      removal={
        item && profile.earners.length > 1
          ? { profile, list: 'earners', item, onRemoved: onSaved }
          : undefined
      }
      {...frame}
    >
      <TextField label="Name" registration={register('name')} error={errors.name} />
      <DollarField
        label="Gross monthly pay"
        hint="Before taxes and deductions."
        registration={register('grossMonthlyIncome')}
        error={errors.grossMonthlyIncome}
      />
      <DollarField
        label="Benefit premiums a month"
        hint="Health, dental or vision premiums taken from this paycheck before tax."
        registration={register('benefitPremiums')}
        error={errors.benefitPremiums}
      />
      {item ? null : (
        <>
          {filingStatus === 'married-filing-jointly' ? null : (
            <p className="text-sm">
              Two earners are estimated as {FILING_STATUS_NAMES['married-filing-jointly']}. Saving
              changes your filing status from {FILING_STATUS_NAMES[filingStatus]}.
            </p>
          )}
          <TaxOverridesNote assumptions={profile.assumptions} />
        </>
      )}
    </ItemFormFrame>
  );
}
