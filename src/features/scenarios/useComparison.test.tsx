import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useComparison } from '@/features/scenarios/useComparison';
import { sampleProfile } from '@/schemas/__fixtures__/profile';
import type { ProjectionInput } from '@/schemas/projection';
import { startComparison } from '@/workers/projectionClient';
import { runComparison, type ComparisonResult } from '@/workers/runComparison';

vi.mock('@/workers/projectionClient', () => ({ startComparison: vi.fn() }));

/** The runs that were started, each to be finished by hand. */
let runs: {
  input: ProjectionInput;
  resolve: (result: ComparisonResult) => void;
  reject: (error: Error) => void;
  cancel: ReturnType<typeof vi.fn>;
}[] = [];

beforeEach(() => {
  runs = [];
  vi.mocked(startComparison).mockImplementation((input) => {
    const cancel = vi.fn();
    const result = new Promise<ComparisonResult>((resolve, reject) => {
      runs.push({ input, resolve, reject, cancel });
    });
    return { result, cancel };
  });
});

const input: ProjectionInput = { profile: sampleProfile, horizonPeriods: 2, seed: 1 };
const changed: ProjectionInput = {
  ...input,
  profile: { ...sampleProfile, scenarios: [] },
};
const comparisonOf = (of: ProjectionInput) => {
  const result = runComparison(of);
  return result.ok ? result.comparison : null;
};

const render = () =>
  renderHook(({ value }: { value: ProjectionInput | null }) => useComparison(value), {
    initialProps: { value: input },
  });

async function finish(index: number, result = runComparison(runs[index]?.input ?? input)) {
  await act(async () => {
    runs[index]?.resolve(result);
    await Promise.resolve();
  });
}

describe('useComparison (AC-11, EC-20, EC-21)', () => {
  it('runs nothing without an input', () => {
    renderHook(() => useComparison(null));
    expect(runs).toHaveLength(0);
  });

  it('is estimating, then ready', async () => {
    const hook = render();
    expect(hook.result.current).toMatchObject({ status: 'estimating', shown: null });
    await finish(0);
    expect(hook.result.current.status).toBe('ready');
    expect(hook.result.current.shown).toEqual({
      comparison: comparisonOf(input),
      profile: sampleProfile,
    });
  });

  it('keeps the old result and its own profile while updating', async () => {
    const hook = render();
    await finish(0);
    hook.rerender({ value: changed });
    expect(hook.result.current.status).toBe('updating');
    expect(hook.result.current.shown?.profile).toBe(sampleProfile);
    await finish(1);
    expect(hook.result.current.shown).toEqual({
      comparison: comparisonOf(changed),
      profile: changed.profile,
    });
  });

  it('cancels the running one on a second change, and when the screen is left', async () => {
    const hook = render();
    hook.rerender({ value: changed });
    expect(runs[0]?.cancel).toHaveBeenCalledOnce();
    await finish(1);
    await finish(0);
    expect(hook.result.current.shown?.profile).toBe(changed.profile);
    hook.unmount();
    expect(runs[1]?.cancel).toHaveBeenCalled();
  });

  it('says that an amount is too large', async () => {
    const hook = render();
    await finish(0, { ok: false, reason: 'too-large' });
    expect(hook.result.current).toMatchObject({ status: 'too-large', shown: null });
  });

  it('says that it failed, and starts again on retry', async () => {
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
    await finish(1);
    expect(hook.result.current.status).toBe('ready');
  });
});
