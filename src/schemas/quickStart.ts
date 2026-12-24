import { z } from 'zod';

import { NonNegativeCentsSchema } from '@/schemas/money';

/**
 * The answers of the quick-start onboarding form: only gross monthly income and the monthly housing
 * expense, as rough numbers (spec 004).
 */
export const QuickStartSchema = z.object({
  grossMonthlyIncome: NonNegativeCentsSchema,
  monthlyHousingExpense: NonNegativeCentsSchema,
});

export type QuickStart = z.infer<typeof QuickStartSchema>;
