import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { addItem, replaceItem } from '@/db/putInProfile';
import { ItemFormFrame } from '@/features/items/ItemFormFrame';
import {
  expenseFormSchema,
  expenseFormValues,
  type ExpenseFormValues,
} from '@/features/items/simpleForms';
import { useSaveItem, type ItemFormProps } from '@/features/items/useSaveItem';
import { EXPENSE_CATEGORY_NAMES } from '@/lib/itemNames';
import { ExpenseCategorySchema, type Expense, type ExpenseCategory } from '@/schemas/profileItems';
import { DollarField } from '@/ui/dollar-field';
import { SelectField } from '@/ui/select-field';
import { TextField } from '@/ui/text-field';

const CATEGORY_OPTIONS = ExpenseCategorySchema.options.map((category) => ({
  value: category,
  label: EXPENSE_CATEGORY_NAMES[category],
}));

/** Adds or edits an Expense. */
export function ExpenseForm({
  item,
  category,
  profile,
  onClose,
  onSaved,
}: ItemFormProps<Expense> & {
  /** The category a new Expense starts with, if it is already known. */
  category?: ExpenseCategory | undefined;
}) {
  // A new item gets its id when the form opens, so that saving twice can't add it twice (EC-11).
  const [id] = useState(() => item?.id ?? crypto.randomUUID());
  const form = useForm<ExpenseFormValues, unknown, Expense>({
    resolver: zodResolver(expenseFormSchema(id)),
    defaultValues: expenseFormValues(item, category),
  });
  const { register, control, formState } = form;
  const { errors } = formState;
  const frame = useSaveItem(
    form,
    (current, expense) =>
      item ? replaceItem(current, 'expenses', expense) : addItem(current, 'expenses', expense),
    onSaved,
  );

  const chosen = ExpenseCategorySchema.safeParse(useWatch({ control, name: 'category' }));
  return (
    <ItemFormFrame
      title={item ? `Edit ${item.name}` : 'Add expense'}
      onClose={onClose}
      removal={item ? { profile, list: 'expenses', item, onRemoved: onSaved } : undefined}
      {...frame}
    >
      <SelectField
        label="Category"
        placeholder="Choose a category"
        options={CATEGORY_OPTIONS}
        registration={register('category')}
        error={errors.category}
      />
      <TextField
        label="Name"
        // The name that an empty field stands for (AC-7).
        placeholder={chosen.success ? EXPENSE_CATEGORY_NAMES[chosen.data] : undefined}
        registration={register('name')}
        error={errors.name}
      />
      <DollarField
        label="Monthly amount"
        registration={register('monthlyAmount')}
        error={errors.monthlyAmount}
      />
    </ItemFormFrame>
  );
}
