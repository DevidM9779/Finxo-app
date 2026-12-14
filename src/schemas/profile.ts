import { z } from 'zod';

import { NonNegativeCentsSchema } from '@/schemas/money';

/**
 * The user's current financial situation (see the glossary in docs/product.md).
 * Walking-skeleton version: only gross monthly income and the monthly housing expense.
 */
export const FinancialProfileSchema = z.object({
  grossMonthlyIncome: NonNegativeCentsSchema,
  monthlyHousingExpense: NonNegativeCentsSchema,
});

export type FinancialProfile = z.infer<typeof FinancialProfileSchema>;
