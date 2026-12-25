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
