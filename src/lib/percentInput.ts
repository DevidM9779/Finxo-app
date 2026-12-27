import { z } from 'zod';

import { parsePercent } from '@/lib/percent';

/**
 * A percentage typed by the user, read as basis points. `rate` is the domain schema that knows the
 * range. Whatever is wrong with the text or the range, the user sees the one `message`.
 */
export function percentInput(rate: z.ZodType<number>, message: string) {
  return z.string().transform((value, ctx) => {
    const bps = rate.safeParse(parsePercent(value));
    if (!bps.success) {
      ctx.addIssue({ code: 'custom', message });
      return z.NEVER;
    }
    return bps.data;
  });
}
