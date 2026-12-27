import { historicalReturns } from '@/data/historicalReturns';
import { projectBaseline } from '@/engine/scenario/projectBaseline';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { ProjectionInputSchema, type Projection } from '@/schemas/projection';

export type ProjectionResult =
  { ok: true; projection: Projection } | { ok: false; reason: 'too-large' };

/**
 * The Baseline Projection on the bundled HistoricalReturns. A plain function, so it is tested
 * without a worker. Invalid input throws a Zod error.
 */
export function runProjection(input: unknown): ProjectionResult {
  const parsed = ProjectionInputSchema.parse(input);
  try {
    return { ok: true, projection: projectBaseline(parsed, taxYear2026, historicalReturns) };
  } catch (error) {
    // An amount left the safe-integer range.
    if (error instanceof RangeError) {
      return { ok: false, reason: 'too-large' };
    }
    throw error;
  }
}
