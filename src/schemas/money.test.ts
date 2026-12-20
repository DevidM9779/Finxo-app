import { describe, expect, it } from 'vitest';

import { PositiveCentsSchema } from '@/schemas/money';

describe('PositiveCentsSchema', () => {
  it.each([1, Number.MAX_SAFE_INTEGER])('accepts %d Cents', (amount) => {
    expect(PositiveCentsSchema.parse(amount)).toBe(amount);
  });

  it.each([
    ['zero', 0],
    ['negative amounts', -1],
    ['fractional cents', 1.5],
    ['strings', '100'],
    ['NaN', Number.NaN],
  ])('rejects %s', (_label, input) => {
    expect(PositiveCentsSchema.safeParse(input).success).toBe(false);
  });
});
