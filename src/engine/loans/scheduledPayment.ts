import { roundCents, type Cents } from '@/engine/money';

import { CENT_BPS_PER_MONTHLY_CENT } from './interest';
import { ratioForRounding } from './ratioForRounding';

/**
 * The scheduled monthly payment of an amortized `term` loan (AC-2, ADR 0018), rounded once, at
 * derivation, half away from zero.
 *
 * With r = a / 120,000 the annuity formula P = B·r / (1 − (1 + r)^−n) is, as an exact rational,
 *
 *   P = B·a·(120,000 + a)ⁿ / (120,000·((120,000 + a)ⁿ − 120,000ⁿ))
 *
 * computed in BigInt, so no floating-point power (which ECMAScript engines only approximate)
 * touches money. At 0 bps that denominator is 0, so the 0% case branches first and uses B / n
 * (EC-1). `termMonths` is a parsed `remainingTermMonths` (1–600).
 */
export function scheduledPayment(balance: Cents, aprBps: number, termMonths: number): Cents {
  const principal = BigInt(balance);
  const periods = BigInt(termMonths);

  if (aprBps === 0) {
    // EC-1: no interest, so equal shares of the balance. Never evaluates the annuity formula.
    return roundCents(ratioForRounding(principal, periods));
  }

  const rate = BigInt(aprBps);
  const grownFactor = (CENT_BPS_PER_MONTHLY_CENT + rate) ** periods;
  const baseFactor = CENT_BPS_PER_MONTHLY_CENT ** periods;
  return roundCents(
    ratioForRounding(
      principal * rate * grownFactor,
      CENT_BPS_PER_MONTHLY_CENT * (grownFactor - baseFactor),
    ),
  );
}
