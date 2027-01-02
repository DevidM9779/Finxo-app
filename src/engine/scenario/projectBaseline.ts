import type { Projection, ProjectionInput } from '@/schemas/projection';
import type { HistoricalReturns } from '@/schemas/returns';
import type { TaxYearTable } from '@/schemas/tax';

import { simulateProfile } from './simulateProfile';

/**
 * The Baseline Projection (spec 007, ADR 0023): the FinancialProfile month by month, without a
 * Scenario's Changes, even when the profile stores some. Pure and deterministic; `input` and
 * `dataset` must already be parsed.
 */
export function projectBaseline(
  input: ProjectionInput,
  table: TaxYearTable,
  dataset: HistoricalReturns,
): Projection {
  return simulateProfile(input, [], table, dataset).projection;
}
