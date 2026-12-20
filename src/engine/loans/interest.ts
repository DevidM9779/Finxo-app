import { roundCents, type Cents } from '@/engine/money';

import { ratioForRounding } from './ratioForRounding';

/** 10,000 bps × 12 months: B × aprBps / 120,000 is one Period's interest in Cents. */
export const CENT_BPS_PER_MONTHLY_CENT = 120_000n;

/**
 * One Period's interest on a Debt's start-of-Period balance (ADR 0018):
 * `roundCents(balance × aprBps / 120,000)`, computed exactly and rounded once, half away from zero.
 * Card interest is compounded monthly, not daily (a documented Assumption, ADR 0004).
 */
export function periodInterest(balance: Cents, aprBps: number): Cents {
  return roundCents(ratioForRounding(BigInt(balance) * BigInt(aprBps), CENT_BPS_PER_MONTHLY_CENT));
}
