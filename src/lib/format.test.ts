import { describe, expect, it } from 'vitest';

import { cents } from '@/engine/money';
import { formatCents } from '@/lib/format';

describe('formatCents', () => {
  it.each([
    [0, '$0.00'],
    [5, '$0.05'],
    [349_950, '$3,499.50'],
    [-1200, '-$12.00'],
    [Number.MAX_SAFE_INTEGER, '$90,071,992,547,409.91'],
  ])('formats %d cents as %s', (amount, expected) => {
    expect(formatCents(cents(amount))).toBe(expected);
  });
});
