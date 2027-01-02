import * as Comlink from 'comlink';

import type { ProjectionInput } from '@/schemas/projection';

import type { ComparisonResult, runComparison } from './runComparison';
import type { ProjectionResult, runProjection } from './runProjection';

export interface WorkerRun<Result> {
  result: Promise<Result>;
  /** Stops the worker. `result` then never settles. */
  cancel: () => void;
}

export type ProjectionRun = WorkerRun<ProjectionResult>;
export type ComparisonRun = WorkerRun<ComparisonResult>;

interface WorkerApi {
  runProjection: typeof runProjection;
  runComparison: typeof runComparison;
}

/**
 * Starts one worker for one call (spec 007, ADR 0023). It stops when it is done or cancelled, so an
 * old result can never arrive later, and a phone doesn't finish work that nobody needs.
 */
function startWorker<Result>(
  call: (api: Comlink.Remote<WorkerApi>) => Promise<Result>,
): WorkerRun<Result> {
  let worker: Worker;
  try {
    worker = new Worker(new URL('./projection.worker.ts', import.meta.url), { type: 'module' });
  } catch (error) {
    return {
      result: Promise.reject(error instanceof Error ? error : new Error('No worker.')),
      cancel: () => undefined,
    };
  }
  const api = Comlink.wrap<WorkerApi>(worker);
  const stop = () => {
    worker.terminate();
  };
  const result = new Promise<Result>((resolve, reject) => {
    // The worker can't start, or crashed.
    worker.addEventListener('error', () => {
      reject(new Error('The projection worker failed.'));
    });
    call(api).then(resolve, reject);
  }).finally(stop);
  return { result, cancel: stop };
}

export function startProjection(input: ProjectionInput): ProjectionRun {
  return startWorker<ProjectionResult>((api) => api.runProjection(input));
}

export function startComparison(input: ProjectionInput): ComparisonRun {
  return startWorker<ComparisonResult>((api) => api.runComparison(input));
}
