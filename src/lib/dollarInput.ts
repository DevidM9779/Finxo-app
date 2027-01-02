import { z } from 'zod';

import { parseDollars } from '@/engine/money';

/** A dollar amount typed by the user. This is the UI boundary where dollars become Cents. */
export const dollarInput = z.string().transform((value, ctx) => {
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

const ABOVE_ZERO = 'Enter an amount above $0.';

/** A dollar amount that must be more than 0 (spec 008, EC-2). */
export const positiveDollarInput = z
  .string()
  .refine((value) => value.trim() !== '', { error: ABOVE_ZERO, abort: true })
  .pipe(dollarInput)
  .refine((amount) => amount > 0, { error: ABOVE_ZERO });
