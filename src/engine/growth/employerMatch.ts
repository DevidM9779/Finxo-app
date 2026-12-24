import { ratioForRounding } from '@/engine/loans/ratioForRounding';
import { roundCents, type Cents } from '@/engine/money';
import type { EmployerMatchTier } from '@/schemas/account';

const BPS_PER_UNIT = 10_000n;

/**
 * The EmployerMatch for one Period (spec 003, ADR 0019). Tiers are filled in order from the first
 * cent contributed: each matches `matchRateBps` of the contributions within its slice of pay, which
 * is `payShareBps` wide. Contributions above the last slice are not matched.
 *
 * The sum is an exact BigInt rational (Cents × bps²), rounded once.
 */
export function employerMatch(
  contribution: Cents,
  pay: Cents,
  tiers: readonly EmployerMatchTier[],
): Cents {
  let unmatched = BigInt(contribution) * BPS_PER_UNIT;
  let matched = 0n;
  for (const { matchRateBps, payShareBps } of tiers) {
    const slice = BigInt(pay) * BigInt(payShareBps);
    const withinSlice = unmatched < slice ? unmatched : slice;
    matched += withinSlice * BigInt(matchRateBps);
    unmatched -= withinSlice;
  }
  return roundCents(ratioForRounding(matched, BPS_PER_UNIT * BPS_PER_UNIT));
}
