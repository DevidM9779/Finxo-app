import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { addItem, replaceItem } from '@/db/putInProfile';
import { ItemFormFrame } from '@/features/items/ItemFormFrame';
import {
  otherIncomeFormSchema,
  otherIncomeFormValues,
  type OtherIncomeFormValues,
} from '@/features/items/simpleForms';
import { useSaveItem, type ItemFormProps } from '@/features/items/useSaveItem';
import type { OtherIncome } from '@/schemas/profileItems';
import { DollarField } from '@/ui/dollar-field';
import { TextField } from '@/ui/text-field';

/** Adds or edits an OtherIncome. */
export function OtherIncomeForm({ item, profile, onClose, onSaved }: ItemFormProps<OtherIncome>) {
  const [id] = useState(() => item?.id ?? crypto.randomUUID());
  const form = useForm<OtherIncomeFormValues, unknown, OtherIncome>({
    resolver: zodResolver(otherIncomeFormSchema(id)),
    defaultValues: otherIncomeFormValues(item),
  });
  const { register, formState } = form;
  const { errors } = formState;
  const frame = useSaveItem(
    form,
    (current, income) =>
      item
        ? replaceItem(current, 'otherIncomes', income)
        : addItem(current, 'otherIncomes', income),
    onSaved,
  );

  return (
    <ItemFormFrame
      title={item ? `Edit ${item.name}` : 'Add other income'}
      onClose={onClose}
      removal={item ? { profile, list: 'otherIncomes', item, onRemoved: onSaved } : undefined}
      {...frame}
    >
      <TextField label="Name" registration={register('name')} error={errors.name} />
      <DollarField
        label="Monthly amount after tax"
        hint="For example side income or child support, after any tax."
        registration={register('monthlyAmount')}
        error={errors.monthlyAmount}
      />
    </ItemFormFrame>
  );
}
