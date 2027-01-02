import { historicalReturns } from '@/data/historicalReturns';
import { compareScenario } from '@/engine/scenario/compareScenario';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import type { Comparison } from '@/schemas/comparison';
import { ProjectionInputSchema } from '@/schemas/projection';

export type ComparisonResult =
  { ok: true; comparison: Comparison } | { ok: false; reason: 'too-large' };

/**
 * The Comparison of the profile's Scenario with the Baseline, on the bundled HistoricalReturns. A
 * plain function, so it is tested without a worker. Invalid input throws a Zod error.
 */
export function runComparison(input: unknown): ComparisonResult {
  const parsed = ProjectionInputSchema.parse(input);
  try {
    return { ok: true, comparison: compareScenario(parsed, taxYear2026, historicalReturns) };
  } catch (error) {
    // An amount left the safe-integer range.
    if (error instanceof RangeError) {
      return { ok: false, reason: 'too-large' };
    }
    throw error;
  }
}
