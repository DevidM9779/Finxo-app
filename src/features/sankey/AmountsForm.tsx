import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { centsToDollarString } from '@/engine/money';
import type { EditableAmount } from '@/features/sankey/editableAmounts';
import { saveEdit } from '@/features/sankey/saveEdit';
import { dollarInput } from '@/lib/dollarInput';
import { Button } from '@/ui/button';
import { DollarField } from '@/ui/dollar-field';

/** One dollar amount per field, by the id of the EditableAmount. */
const AmountsFormSchema = z.record(z.string(), dollarInput);
type AmountsFormValues = z.input<typeof AmountsFormSchema>;
type Amounts = z.output<typeof AmountsFormSchema>;

/** Edits the amounts behind one Node. Only the fields the user changed are written. */
export function AmountsForm({
  fields: storedFields,
  onSaved,
}: {
  fields: EditableAmount[];
  onSaved: () => void;
}) {
  // The amounts as they were when the sheet opened. A change made elsewhere in the meantime must
  // neither move the user's fields nor count as the user's own change.
  const [fields] = useState(storedFields);
  const [problem, setProblem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AmountsFormValues, unknown, Amounts>({
    resolver: zodResolver(AmountsFormSchema),
    defaultValues: Object.fromEntries(
      fields.map(({ id, amount }) => [id, centsToDollarString(amount)]),
    ),
  });

  const onSubmit = async (amounts: Amounts) => {
    setProblem(null);
    const reason = await saveEdit((profile) =>
      fields.reduce((edited, { id, amount, apply }) => {
        const typed = amounts[id];
        return typed === undefined || typed === amount ? edited : apply(edited, typed);
      }, profile),
    );
    if (reason === null) {
      onSaved();
    } else {
      setProblem(reason);
    }
  };

  return (
    <form
      noValidate
      aria-label="Edit amounts"
      className="flex flex-col gap-4"
      onSubmit={(event) => void handleSubmit(onSubmit)(event)}
    >
      {fields.map(({ id, label }) => (
        <DollarField key={id} label={label} registration={register(id)} error={errors[id]} />
      ))}
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      <Button type="submit" disabled={isSubmitting} className="w-full">
        Save
      </Button>
    </form>
  );
}
