import type { Allocation } from '@/schemas/account';
import type { HistoricalYear } from '@/schemas/returns';

import { twelfthRoot } from './growthIndex';

const BPS_PER_UNIT = 10_000;

/**
 * One month's Nominal growth factor for an Account in one historical year (ADRs 0011 and 0019):
 * the twelfth root of (1 + allocation-weighted real return) × (1 + inflation Assumption).
 *
 * An asset class's real growth is (1 + its Nominal return) × `previousCpi` ÷ this year's CPI. The
 * allocation is constant, i.e. rebalanced. Both CPI values are December CPI-U × 1,000.
 * Keep the order of operations: the golden values depend on it in rare half-cent cases.
 */
export function monthlyGrowthFactor(
  year: HistoricalYear,
  previousCpi: number,
  allocation: Allocation,
  inflationBps: number,
): number {
  const realGrowth = (returnBps: number) =>
    ((BPS_PER_UNIT + returnBps) * previousCpi) / (BPS_PER_UNIT * year.cpiThousandths);
  const weightedRealGrowth =
    (allocation.stocksBps * realGrowth(year.stocksBps) +
      allocation.bondsBps * realGrowth(year.bondsBps) +
      allocation.cashBps * realGrowth(year.cashBps)) /
    BPS_PER_UNIT;
  return twelfthRoot(weightedRealGrowth * ((BPS_PER_UNIT + inflationBps) / BPS_PER_UNIT));
}
