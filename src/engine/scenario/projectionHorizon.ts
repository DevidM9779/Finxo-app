import { monthsBetween } from '@/engine/startMonth/monthsBetween';
import { MAX_HORIZON_PERIODS } from '@/schemas/period';

/**
 * How many Periods a Projection covers: from the Start month until December of the year the user
 * reaches the target age, at most 50 years. `null` when that year has passed.
 */
export function projectionHorizon(
  startMonth: string,
  birthYear: number,
  targetAge: number,
): number | null {
  const lastMonth = `${String(birthYear + targetAge)}-12`;
  const periods = monthsBetween(startMonth, lastMonth) + 1;
  return periods > 0 ? Math.min(periods, MAX_HORIZON_PERIODS) : null;
}
