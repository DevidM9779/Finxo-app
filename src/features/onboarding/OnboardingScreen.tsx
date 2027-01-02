import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';

import { requestPersistentStorage } from '@/db/persistentStorage';
import { profileRepository } from '@/db/profileRepository';
import { centsToDollarString } from '@/engine/money';
import {
  OnboardingFormSchema,
  type OnboardingFormValues,
} from '@/features/onboarding/onboardingFormSchema';
import { applyQuickStart, quickStartAnswers } from '@/features/onboarding/quickStartProfile';
import { startMonthOf } from '@/lib/startMonth';
import { useStoredProfile } from '@/lib/useStoredProfile';
import type { QuickStart } from '@/schemas/quickStart';
import { Button } from '@/ui/button';
import { DollarField } from '@/ui/dollar-field';
import { UnreadableProfile } from '@/ui/unreadable-profile';

/** Quick-start screen: enter gross monthly income and housing, save on the device, see the Sankey. */
export function OnboardingScreen() {
  const stored = useStoredProfile();
  switch (stored.status) {
    case 'loading':
      return <p className="text-muted-foreground">Loading…</p>;
    case 'invalid':
      return <UnreadableProfile />;
    case 'missing':
      return <ProfileForm storedAnswers={null} offersRestore />;
    case 'ready':
      return <ProfileForm storedAnswers={quickStartAnswers(stored.profile)} />;
  }
}

function toFormValues(answers: QuickStart | null): OnboardingFormValues {
  return {
    grossMonthlyIncome: answers ? centsToDollarString(answers.grossMonthlyIncome) : '',
    monthlyHousingExpense: answers ? centsToDollarString(answers.monthlyHousingExpense) : '',
  };
}

function ProfileForm({
  storedAnswers,
  offersRestore = false,
}: {
  storedAnswers: QuickStart | null;
  /** Only for a new user: a stored profile would be replaced. */
  offersRestore?: boolean;
}) {
  const titleId = useId();
  const navigate = useNavigate();
  const [status, setStatus] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingFormValues, unknown, QuickStart>({
    resolver: zodResolver(OnboardingFormSchema),
    defaultValues: toFormValues(storedAnswers),
    // The stored numbers can change in another tab, for example through a Restore (spec 009,
    // AC-12). Fields the user hasn't changed follow, so that saving can't bring old amounts back.
    values: toFormValues(storedAnswers),
    resetOptions: { keepDirtyValues: true },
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
    } catch {
      setStatus('Could not save. Please try again.');
      return;
    }
    // Not awaited: some browsers ask the user, and that must not hold up the Sankey.
    void requestPersistentStorage();
    await navigate('/');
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
      {offersRestore ? (
        <p className="flex flex-wrap items-center justify-center gap-x-2 text-sm">
          <span>Have a backup?</span>
          <Link
            to="/backup"
            className="inline-flex min-h-11 items-center rounded-md font-medium underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            Restore it
          </Link>
        </p>
      ) : null}
    </form>
  );
}
