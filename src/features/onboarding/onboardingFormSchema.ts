import { z } from 'zod';

import { dollarInput } from '@/lib/dollarInput';
import { QuickStartSchema } from '@/schemas/quickStart';

/** Form fields are strings; the parsed output is a valid QuickStart. */
export const OnboardingFormSchema = z
  .object({
    grossMonthlyIncome: dollarInput,
    monthlyHousingExpense: dollarInput,
  })
  .pipe(QuickStartSchema);

export type OnboardingFormValues = z.input<typeof OnboardingFormSchema>;
