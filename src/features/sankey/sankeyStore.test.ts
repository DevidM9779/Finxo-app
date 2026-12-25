import { beforeEach, describe, expect, it } from 'vitest';

import { TAX_SETTINGS, useSankeyStore } from '@/features/sankey/sankeyStore';

beforeEach(() => {
  useSankeyStore.setState(useSankeyStore.getInitialState());
});

describe('useSankeyStore', () => {
  it('starts with nothing selected', () => {
    expect(useSankeyStore.getState().selected).toBeNull();
  });

  it('selects a Node, then the tax settings, then nothing', () => {
    const { select, clear } = useSankeyStore.getState();
    select('expense:housing');
    expect(useSankeyStore.getState().selected).toBe('expense:housing');
    select(TAX_SETTINGS);
    expect(useSankeyStore.getState().selected).toBe('tax-settings');
    clear();
    expect(useSankeyStore.getState().selected).toBeNull();
  });

  it('holds only the selection, never profile data (AC-25, ADR 0008)', () => {
    useSankeyStore.getState().select('gross-pay');
    const data = Object.entries(useSankeyStore.getState()).filter(
      ([, value]) => typeof value !== 'function',
    );
    expect(data).toEqual([['selected', 'gross-pay']]);
  });
});
