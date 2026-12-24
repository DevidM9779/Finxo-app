/**
 * Compounding helpers for the growth engine (ADR 0019).
 *
 * The built-in power and cube-root functions may differ between JavaScript engines, which would
 * make the same seed give different Cents. These helpers use only `+`, `-`, `*`, `/` and
 * `Math.sqrt`, which every engine computes identically. Keep the order of operations: the golden
 * values depend on it in rare half-cent cases.
 */

const BPS_PER_UNIT = 10_000;
const MONTHS_PER_YEAR = 12;

/** Enough Newton steps to converge fully for every growth factor the engine uses. */
const NEWTON_STEPS = 10;

/** The twelfth root of `x` (x > 0): turns a yearly growth factor into a monthly one. */
export function twelfthRoot(x: number): number {
  // x^(1/12) is the cube root of x^(1/4).
  const fourthRoot = Math.sqrt(Math.sqrt(x));
  let root = 1;
  for (let step = 0; step < NEWTON_STEPS; step += 1) {
    root = (2 * root + fourthRoot / (root * root)) / 3;
  }
  return root;
}

/**
 * How much a price or contribution level has grown after `months` months at a yearly rate:
 * (1 + rate)^(months / 12). It is exactly 1 at 0 months or 0 bps.
 */
export function growthIndex(rateBps: number, months: number): number {
  const yearlyFactor = (BPS_PER_UNIT + rateBps) / BPS_PER_UNIT;
  const monthlyFactor = twelfthRoot(yearlyFactor);
  const fullYears = Math.floor(months / MONTHS_PER_YEAR);
  const remainingMonths = months % MONTHS_PER_YEAR;
  let index = 1;
  for (let year = 0; year < fullYears; year += 1) {
    index *= yearlyFactor;
  }
  for (let month = 0; month < remainingMonths; month += 1) {
    index *= monthlyFactor;
  }
  return index;
}
