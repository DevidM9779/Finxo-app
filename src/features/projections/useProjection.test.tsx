import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useProjectionStore } from '@/features/projections/projectionStore';
import { useProjection } from '@/features/projections/useProjection';
import { sampleProfile } from '@/schemas/__fixtures__/profile';
import type { ProjectionInput } from '@/schemas/projection';
import { startProjection } from '@/workers/projectionClient';
import { runProjection, type ProjectionResult } from '@/workers/runProjection';

vi.mock('@/workers/projectionClient', () => ({ startProjection: vi.fn() }));

/** The runs that were started, each to be finished by hand. */
let runs: {
  input: ProjectionInput;
  resolve: (result: ProjectionResult) => void;
  reject: (error: Error) => void;
  cancel: ReturnType<typeof vi.fn>;
}[] = [];

beforeEach(() => {
  runs = [];
  useProjectionStore.setState(useProjectionStore.getInitialState());
  vi.mocked(startProjection).mockImplementation((input) => {
    const cancel = vi.fn();
    const result = new Promise<ProjectionResult>((resolve, reject) => {
      runs.push({ input, resolve, reject, cancel });
    });
    return { result, cancel };
  });
});

const input: ProjectionInput = { profile: sampleProfile, horizonPeriods: 2, seed: 1 };
const renamed: ProjectionInput = {
  ...input,
  profile: { ...sampleProfile, otherIncomes: [] },
};
const resultOf = (of: ProjectionInput) => runProjection(of);
const projectionOf = (of: ProjectionInput) => {
  const result = resultOf(of);
  return result.ok ? result.projection : null;
};

const render = () =>
  renderHook(({ value }: { value: ProjectionInput }) => useProjection(value), {
    initialProps: { value: input },
  });

async function finish(index: number, result = resultOf(runs[index]?.input ?? input)) {
  await act(async () => {
    runs[index]?.resolve(result);
    await Promise.resolve();
  });
}

describe('useProjection (AC-15, EC-15)', () => {
  it('is estimating, then ready', async () => {
    const hook = render();
    expect(hook.result.current).toMatchObject({ status: 'estimating', shown: null });
    await finish(0);
    expect(hook.result.current.status).toBe('ready');
    expect(hook.result.current.shown).toEqual({
      projection: projectionOf(input),
      profile: sampleProfile,
    });
  });

  it('keeps the old result and its own profile while updating', async () => {
    const hook = render();
    await finish(0);
    hook.rerender({ value: renamed });
    expect(hook.result.current.status).toBe('updating');
    expect(hook.result.current.shown?.profile).toBe(sampleProfile);
    await finish(1);
    expect(hook.result.current.status).toBe('ready');
    expect(hook.result.current.shown).toEqual({
      projection: projectionOf(renamed),
      profile: renamed.profile,
    });
  });

  it('cancels the running one on a second change, and ignores its result', async () => {
    const hook = render();
    hook.rerender({ value: renamed });
    expect(runs[0]?.cancel).toHaveBeenCalledOnce();
    await finish(1);
    await finish(0);
    expect(hook.result.current.shown?.profile).toBe(renamed.profile);
  });

  it('cancels when the screen is left', () => {
    const hook = render();
    hook.unmount();
    expect(runs[0]?.cancel).toHaveBeenCalledOnce();
  });

  it('says that an amount is too large (EC-13)', async () => {
    const hook = render();
    await finish(0, { ok: false, reason: 'too-large' });
    expect(hook.result.current).toMatchObject({ status: 'too-large', shown: null });
  });

  it('says that it failed, and starts again on retry (EC-14)', async () => {
    const hook = render();
    await act(async () => {
      runs[0]?.reject(new Error('crashed'));
      await Promise.resolve();
    });
    expect(hook.result.current.status).toBe('failed');
    act(() => {
      hook.result.current.retry();
    });
    expect(runs).toHaveLength(2);
    expect(hook.result.current.status).toBe('estimating');
    await finish(1);
    expect(hook.result.current.status).toBe('ready');
  });

  it('starts no new run when the view changes (AC-22)', async () => {
    render();
    await finish(0);
    act(() => {
      useProjectionStore.getState().setView('nominal');
    });
    expect(useProjectionStore.getState().view).toBe('nominal');
    expect(runs).toHaveLength(1);
  });
});
