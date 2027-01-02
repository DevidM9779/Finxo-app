import { useSimulation } from '@/features/projections/useSimulation';
import type { Comparison } from '@/schemas/comparison';
import type { FinancialProfile } from '@/schemas/profile';
import type { ProjectionInput } from '@/schemas/projection';
import { startComparison } from '@/workers/projectionClient';

export interface ShownComparison {
  comparison: Comparison;
  /** The profile it was computed from, so names and amounts always match (EC-20). */
  profile: FinancialProfile;
}

const show = (
  { comparison }: { ok: true; comparison: Comparison },
  profile: FinancialProfile,
): ShownComparison => ({ comparison, profile });

/** Runs the Comparison of `input` in a worker. See `useSimulation`. */
export function useComparison(input: ProjectionInput | null) {
  return useSimulation(startComparison, show, input);
}
