import { z } from 'zod';

import { isCents, type Cents } from '@/engine/money';

/** An integer number of cents. The type and guard come from `engine/money.ts` (ADR 0015). */
export const CentsSchema = z.custom<Cents>(isCents, {
  error: 'Expected a whole number of cents',
});

/** A `Cents` amount that is zero or more, e.g. an income or an expense. */
export const NonNegativeCentsSchema = CentsSchema.refine((amount) => amount >= 0, {
  error: 'Amount must be zero or more.',
});

/** A `Cents` amount that is more than zero, e.g. a monthly payment or an ExtraPayment. */
export const PositiveCentsSchema = CentsSchema.refine((amount) => amount > 0, {
  error: 'Amount must be more than zero.',
});
