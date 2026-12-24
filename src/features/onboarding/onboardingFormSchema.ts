import { z } from 'zod';

import { parseDollars } from '@/engine/money';
import { QuickStartSchema } from '@/schemas/quickStart';

/** A dollar amount typed by the user. This is the UI boundary where dollars become Cents. */
const dollarInput = z.string().transform((value, ctx) => {
  if (value.trim() === '') {
    ctx.addIssue({ code: 'custom', message: 'Enter an amount (it can be 0).' });
    return z.NEVER;
  }
  const amount = parseDollars(value);
  if (amount === null) {
    ctx.addIssue({ code: 'custom', message: 'Enter a dollar amount like 1,250 or 1250.50.' });
    return z.NEVER;
  }
  return amount;
});

/** Form fields are strings; the parsed output is a valid QuickStart. */
export const OnboardingFormSchema = z
  .object({
    grossMonthlyIncome: dollarInput,
    monthlyHousingExpense: dollarInput,
  })
  .pipe(QuickStartSchema);

export type OnboardingFormValues = z.input<typeof OnboardingFormSchema>;
