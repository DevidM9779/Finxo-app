/**
 * Exact rationals → roundable numbers (spec 002 plan.md "Precision strategy", ADR 0018).
 *
 * The debt engine builds each money amount as an exact rational `numerator / denominator` in
 * BigInt. This helper does NOT round. It returns a plain number in the same half-unit bucket as the
 * exact quotient q + r/d, so that `roundCents()` (the only rounding point, ADR 0015) rounds it
 * exactly as it would round the true value:
 *
 * - q + 0.25 when 2r < d (below a half: rounds to q)
 * - q + 0.5  when 2r = d (an exact tie: rounds half away from zero, to q + 1)
 * - q + 0.75 when 2r > d (above a half: rounds to q + 1)
 *
 * Quarter offsets are exactly representable for q ≤ 2⁵¹ − 1 (about $22 trillion in Cents).
 */

/** Above this quotient, q + 0.25 and q + 0.75 are no longer exactly representable as numbers. */
const MAX_QUOTIENT = 2n ** 51n - 1n;

/**
 * Maps the exact non-negative ratio `numerator / denominator` onto a number that `roundCents()`
 * rounds to the same result as the exact value. Throws a `RangeError` for a negative numerator, a
 * denominator ≤ 0, or a quotient above 2⁵¹ − 1 (EC-11): precision is never lost silently.
 * Messages are fixed and never include the values: they derive from the user's own numbers
 * (CLAUDE.md Privacy).
 */
export function ratioForRounding(numerator: bigint, denominator: bigint): number {
  if (denominator <= 0n) {
    throw new RangeError('Ratio denominator must be positive.');
  }
  if (numerator < 0n) {
    throw new RangeError('Ratio numerator must be zero or more.');
  }
  const quotient = numerator / denominator;
  if (quotient > MAX_QUOTIENT) {
    throw new RangeError('Amount is too large to compute exactly.');
  }
  const twiceRemainder = 2n * (numerator % denominator);
  const halfUnitOffset =
    twiceRemainder < denominator ? 0.25 : twiceRemainder === denominator ? 0.5 : 0.75;
  return Number(quotient) + halfUnitOffset;
}
