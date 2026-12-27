import type { GrowthProjection, GrowthSimulationInput } from '@/schemas/growth';
import type { HistoricalReturns } from '@/schemas/returns';

import { simulateAccounts } from './simulateAccounts';

/**
 * Grows a set of Accounts through many MarketPaths and returns their GrowthProjection (spec 003,
 * ADRs 0011 and 0019). Pure and deterministic: see `simulateAccounts`.
 */
export function simulateGrowth(
  input: GrowthSimulationInput,
  dataset: HistoricalReturns,
): GrowthProjection {
  return simulateAccounts(input, dataset).projection;
}
