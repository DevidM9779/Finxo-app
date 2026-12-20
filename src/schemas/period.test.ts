import { describe, expect, it } from 'vitest';

import { HorizonSchema, PeriodSchema } from '@/schemas/period';

describe('PeriodSchema', () => {
  it.each([0, 599])('accepts Period %d', (period) => {
    expect(PeriodSchema.parse(period)).toBe(period);
  });

  it.each([-1, 600, 1.5, '5', null])('rejects %s', (period) => {
    expect(PeriodSchema.safeParse(period).success).toBe(false);
  });
});

describe('HorizonSchema', () => {
  it.each([1, 600])('accepts a Horizon of %d Periods', (horizon) => {
    expect(HorizonSchema.parse(horizon)).toBe(horizon);
  });

  it.each([0, 601, 2.5, '12', null])('rejects %s', (horizon) => {
    expect(HorizonSchema.safeParse(horizon).success).toBe(false);
  });
});
