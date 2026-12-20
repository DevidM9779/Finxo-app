import { describe, expect, it } from 'vitest';

import { BasisPointsSchema } from '@/schemas/rates';

describe('BasisPointsSchema', () => {
  it.each([0, 620, 10_000])('accepts %d bps', (bps) => {
    expect(BasisPointsSchema.parse(bps)).toBe(bps);
  });

  it.each([
    ['negative rates', -1],
    ['fractional bps', 5.5],
    ['strings', '100'],
    ['NaN', Number.NaN],
    ['unsafe integers', 2 ** 53],
  ])('rejects %s', (_label, input) => {
    expect(BasisPointsSchema.safeParse(input).success).toBe(false);
  });
});
