import { useSimulation, type SimulationStatus } from '@/features/projections/useSimulation';
import type { FinancialProfile } from '@/schemas/profile';
import type { Projection, ProjectionInput } from '@/schemas/projection';
import { startProjection } from '@/workers/projectionClient';

export interface ShownProjection {
  projection: Projection;
  /** The profile it was computed from, so names and amounts always match (EC-15). */
  profile: FinancialProfile;
}

export type ProjectionStatus = SimulationStatus;

const show = (
  { projection }: { ok: true; projection: Projection },
  profile: FinancialProfile,
): ShownProjection => ({ projection, profile });

/** Runs the Baseline Projection of `input` in a worker. See `useSimulation`. */
export function useProjection(input: ProjectionInput | null) {
  return useSimulation(startProjection, show, input);
}
