import { useEffect, useState } from 'react';

import type { FinancialProfile } from '@/schemas/profile';
import type { Projection, ProjectionInput } from '@/schemas/projection';
import { startProjection } from '@/workers/projectionClient';

export interface ShownProjection {
  projection: Projection;
  /** The profile it was computed from, so names and amounts always match (EC-15). */
  profile: FinancialProfile;
}

export type ProjectionStatus = 'estimating' | 'ready' | 'updating' | 'too-large' | 'failed';

/** How the last finished run ended. */
interface Finished {
  input: ProjectionInput;
  attempt: number;
  failure: 'too-large' | 'failed' | null;
  shown: ShownProjection | null;
}

/**
 * Runs the Baseline Projection of `input` in a worker, again whenever `input` changes, so keep it
 * the same object while nothing changed. `null` runs nothing.
 */
export function useProjection(input: ProjectionInput | null): {
  status: ProjectionStatus;
  shown: ShownProjection | null;
  retry: () => void;
} {
  const [attempt, setAttempt] = useState(0);
  const [finished, setFinished] = useState<Finished | null>(null);

  useEffect(() => {
    if (!input) {
      return;
    }
    let isCurrent = true;
    const run = startProjection(input);
    const finish = (failure: Finished['failure'], shown: ShownProjection | null) => {
      if (isCurrent) {
        setFinished({ input, attempt, failure, shown });
      }
    };
    run.result.then(
      (result) => {
        if (result.ok) {
          finish(null, { projection: result.projection, profile: input.profile });
        } else {
          finish(result.reason, null);
        }
      },
      () => {
        finish('failed', null);
      },
    );
    return () => {
      isCurrent = false;
      run.cancel();
    };
  }, [input, attempt]);

  const retry = () => {
    setAttempt((count) => count + 1);
  };
  const shown = finished?.shown ?? null;
  if (finished?.input !== input || finished.attempt !== attempt) {
    return { status: shown ? 'updating' : 'estimating', shown, retry };
  }
  return { status: finished.failure ?? 'ready', shown, retry };
}
