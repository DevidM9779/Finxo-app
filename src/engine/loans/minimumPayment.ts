import { addCents, cents, roundCents, type Cents } from '@/engine/money';

import { ratioForRounding } from './ratioForRounding';

/** The MinimumPayment's floor: $25. */
export const MINIMUM_PAYMENT_FLOOR = cents(2_500);

/** The MinimumPayment's principal part is 1% of the start-of-Period balance: B / 100. */
const BALANCE_SHARE_DIVISOR = 100n;

/**
 * The MinimumPayment of a `revolving` Debt for one Period (AC-7, ADR 0018): that Period's interest
 * plus 1% of the start-of-Period balance, at least $25, or the whole balance plus interest if that
 * is less. The 1% part is rounded once, half away from zero: `roundCents(balance / 100)`.
 */
export function minimumPayment(startBalance: Cents, interest: Cents): Cents {
  const owed = addCents(startBalance, interest);
  const onePercent = roundCents(ratioForRounding(BigInt(startBalance), BALANCE_SHARE_DIVISOR));
  const minimum = Math.max(MINIMUM_PAYMENT_FLOOR, addCents(interest, onePercent));
  return cents(Math.min(owed, minimum));
}
