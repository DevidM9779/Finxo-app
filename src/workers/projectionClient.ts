import * as Comlink from 'comlink';

import type { ProjectionInput } from '@/schemas/projection';

import type { ProjectionResult, runProjection } from './runProjection';

export interface ProjectionRun {
  result: Promise<ProjectionResult>;
  /** Stops the worker. `result` then never settles. */
  cancel: () => void;
}

/**
 * Starts one worker for one Projection (spec 007, ADR 0023). It stops when it is done or cancelled,
 * so an old result can never arrive later, and a phone doesn't finish work that nobody needs.
 */
export function startProjection(input: ProjectionInput): ProjectionRun {
  let worker: Worker;
  try {
    worker = new Worker(new URL('./projection.worker.ts', import.meta.url), { type: 'module' });
  } catch (error) {
    return {
      result: Promise.reject(error instanceof Error ? error : new Error('No worker.')),
      cancel: () => undefined,
    };
  }
  const api = Comlink.wrap<{ runProjection: typeof runProjection }>(worker);
  const stop = () => {
    worker.terminate();
  };
  const result = new Promise<ProjectionResult>((resolve, reject) => {
    // The worker can't start, or crashed.
    worker.addEventListener('error', () => {
      reject(new Error('The projection worker failed.'));
    });
    api.runProjection(input).then(resolve, reject);
  }).finally(stop);
  return { result, cancel: stop };
}
