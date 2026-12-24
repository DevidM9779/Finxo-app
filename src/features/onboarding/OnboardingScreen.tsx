import { zodResolver } from '@hookform/resolvers/zod';
import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState } from 'react';
import { useForm, type FieldError, type UseFormRegisterReturn } from 'react-hook-form';

import { profileRepository } from '@/db/profileRepository';
import { centsToDollarString, subtractCents } from '@/engine/money';
import {
  OnboardingFormSchema,
  type OnboardingFormValues,
} from '@/features/onboarding/onboardingFormSchema';
import { applyQuickStart, quickStartAnswers } from '@/features/onboarding/quickStartProfile';
import { formatCents } from '@/lib/format';
import { startMonthOf } from '@/lib/startMonth';
import type { QuickStart } from '@/schemas/quickStart';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { Label } from '@/ui/label';

/** Quick-start screen: enter gross monthly income and housing, save on the device, see what's left. */
export function OnboardingScreen() {
  // undefined while loading; null when nothing has been saved yet.
  const profile = useLiveQuery(() => profileRepository.load());

  if (profile === undefined) {
    return <p className="text-muted-foreground">Loading…</p>;
  }

  const answers = profile && quickStartAnswers(profile);

  return (
    <div className="flex flex-col gap-6">
      <ProfileForm initialAnswers={answers} />
      <MonthlyRemainder answers={answers} />
    </div>
  );
}

function toFormValues(answers: QuickStart | null): OnboardingFormValues {
  return {
    grossMonthlyIncome: answers ? centsToDollarString(answers.grossMonthlyIncome) : '',
    monthlyHousingExpense: answers ? centsToDollarString(answers.monthlyHousingExpense) : '',
  };
}

function ProfileForm({ initialAnswers }: { initialAnswers: QuickStart | null }) {
  const titleId = useId();
  const [status, setStatus] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingFormValues, unknown, QuickStart>({
    resolver: zodResolver(OnboardingFormSchema),
    defaultValues: toFormValues(initialAnswers),
  });

  const onSubmit = async (answers: QuickStart) => {
    setStatus('');
    try {
      await profileRepository.update((current) =>
        applyQuickStart(current, answers, {
          startMonth: startMonthOf(new Date()),
          newId: () => crypto.randomUUID(),
        }),
      );
      setStatus('Saved on this device.');
    } catch {
      setStatus('Could not save. Please try again.');
    }
  };

  return (
    <form
      noValidate
      aria-labelledby={titleId}
      className="flex flex-col gap-5"
      onSubmit={(event) => void handleSubmit(onSubmit)(event)}
    >
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className="text-xl font-semibold">
          Your month
        </h2>
        <p className="text-sm text-muted-foreground">
          Rough numbers are fine. Everything stays on this device.
        </p>
      </div>

      <DollarField
        label="Gross monthly income"
        hint="Your pay before taxes and deductions."
        registration={register('grossMonthlyIncome')}
        error={errors.grossMonthlyIncome}
      />
      <DollarField
        label="Monthly housing"
        hint="Rent or mortgage payment."
        registration={register('monthlyHousingExpense')}
        error={errors.monthlyHousingExpense}
      />

      <Button type="submit" disabled={isSubmitting} className="w-full">
        Save
      </Button>
      <p role="status" className="min-h-5 text-sm text-muted-foreground">
        {status}
      </p>
    </form>
  );
}

function DollarField({
  label,
  hint,
  registration,
  error,
}: {
  label: string;
  hint: string;
  registration: UseFormRegisterReturn;
  error: FieldError | undefined;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <p id={hintId} className="text-sm text-muted-foreground">
        {hint}
      </p>
      <div className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground"
        >
          $
        </span>
        <Input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          className="pl-7"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${hintId} ${errorId}` : hintId}
          {...registration}
        />
      </div>
      {error?.message ? (
        <p id={errorId} className="text-sm text-destructive">
          {error.message}
        </p>
      ) : null}
    </div>
  );
}

/** What's left of gross income after housing, from the saved profile. Taxes are not included yet. */
function MonthlyRemainder({ answers }: { answers: QuickStart | null }) {
  const headingId = useId();
  const remainder = answers
    ? subtractCents(answers.grossMonthlyIncome, answers.monthlyHousingExpense)
    : null;

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-1 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <h2 id={headingId} className="text-base font-medium">
        Left after housing
      </h2>
      {remainder === null ? (
        <p className="text-sm text-muted-foreground">
          Save your income and housing to see what&apos;s left each month.
        </p>
      ) : (
        <>
          <p className="text-3xl font-semibold tabular-nums">{formatCents(remainder)}</p>
          <p className="text-sm text-muted-foreground">
            {remainder < 0
              ? 'per month. Housing costs more than your gross income.'
              : 'per month, before taxes and other expenses.'}
          </p>
        </>
      )}
    </section>
  );
}
