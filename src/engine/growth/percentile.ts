import { cents } from '@/engine/money';
import type { Band } from '@/schemas/growth';

/**
 * The Band (10th / 50th / 90th percentile) of one amount per run, using the nearest rank: the
 * ceil(p × N / 100)-th smallest of N values (ADR 0019). Every percentile is therefore a balance
 * that was really simulated. `values` holds whole Cents and is not changed.
 * Throws a `RangeError` when `values` is empty.
 */
export function nearestRankBand(values: Float64Array): Band {
  const sorted = values.toSorted();
  const percentile = (p: number) =>
    cents(sorted[Math.ceil((p * sorted.length) / 100) - 1] ?? Number.NaN);
  return { p10: percentile(10), p50: percentile(50), p90: percentile(90) };
}
