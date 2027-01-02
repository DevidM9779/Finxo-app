import { useEffect, useState } from 'react';

import type { FinancialProfile } from '@/schemas/profile';
import type { ProjectionInput } from '@/schemas/projection';
import type { WorkerRun } from '@/workers/projectionClient';

export type SimulationStatus = 'estimating' | 'ready' | 'updating' | 'too-large' | 'failed';

interface TooLarge {
  ok: false;
  reason: 'too-large';
}

/** How the last finished run ended. */
interface Finished<Shown> {
  input: ProjectionInput;
  attempt: number;
  failure: 'too-large' | 'failed' | null;
  shown: Shown | null;
}

/**
 * Runs one simulation of `input` in a worker, again whenever `input` changes, so keep it the same
 * object while nothing changed. `null` runs nothing. While a new run is on its way, the last result
 * stays visible. `start` and `show` must be the same functions on every render.
 */
export function useSimulation<Result extends { ok: true }, Shown>(
  start: (input: ProjectionInput) => WorkerRun<Result | TooLarge>,
  show: (result: Result, profile: FinancialProfile) => Shown,
  input: ProjectionInput | null,
): { status: SimulationStatus; shown: Shown | null; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [finished, setFinished] = useState<Finished<Shown> | null>(null);

  useEffect(() => {
    if (!input) {
      return;
    }
    let isCurrent = true;
    const run = start(input);
    const finish = (failure: Finished<Shown>['failure'], shown: Shown | null) => {
      if (isCurrent) {
        setFinished({ input, attempt, failure, shown });
      }
    };
    run.result.then(
      (result) => {
        if (result.ok) {
          finish(null, show(result, input.profile));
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
  }, [start, show, input, attempt]);

  const retry = () => {
    setAttempt((count) => count + 1);
  };
  const shown = finished?.shown ?? null;
  if (finished?.input !== input || finished.attempt !== attempt) {
    return { status: shown ? 'updating' : 'estimating', shown, retry };
  }
  return { status: finished.failure ?? 'ready', shown, retry };
}
