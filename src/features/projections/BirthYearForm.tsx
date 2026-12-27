import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { useSaveItem } from '@/features/items/useSaveItem';
import {
  birthYearFormSchema,
  type BirthYearFormValues,
} from '@/features/projections/assumptionsFormSchema';
import type { FinancialProfile } from '@/schemas/profile';
import { Button } from '@/ui/button';
import { TextField } from '@/ui/text-field';

/** Asks for what a Projection can't do without (AC-17). Saving it shows the Projection. */
export function BirthYearForm({ profile }: { profile: FinancialProfile }) {
  const form = useForm<BirthYearFormValues, unknown, { birthYear: number; targetAge: number }>({
    resolver: zodResolver(birthYearFormSchema(profile.startMonth)),
    defaultValues: { birthYear: '', targetAge: String(profile.assumptions.targetAge) },
  });
  const { problem, isSubmitting, onSubmit } = useSaveItem(
    form,
    (current, { birthYear, targetAge }) => ({
      ...current,
      birthYear,
      assumptions: { ...current.assumptions, targetAge },
    }),
    // The screen follows the stored profile, so there is nothing else to do.
    () => undefined,
  );
  const { errors } = form.formState;
  return (
    <form
      noValidate
      aria-label="Your age"
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <p>When were you born? Finxo projects until the year you reach your target age.</p>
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
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      <Button type="submit" disabled={isSubmitting} className="w-full">
        Show my future
      </Button>
    </form>
  );
}
