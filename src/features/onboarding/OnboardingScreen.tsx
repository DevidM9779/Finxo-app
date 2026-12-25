import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';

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
      return <ProfileForm initialAnswers={null} />;
    case 'ready':
      return <ProfileForm initialAnswers={quickStartAnswers(stored.profile)} />;
  }
}

function toFormValues(answers: QuickStart | null): OnboardingFormValues {
  return {
    grossMonthlyIncome: answers ? centsToDollarString(answers.grossMonthlyIncome) : '',
    monthlyHousingExpense: answers ? centsToDollarString(answers.monthlyHousingExpense) : '',
  };
}

function ProfileForm({ initialAnswers }: { initialAnswers: QuickStart | null }) {
  const titleId = useId();
  const navigate = useNavigate();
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
    } catch {
      setStatus('Could not save. Please try again.');
      return;
    }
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
    </form>
  );
}
