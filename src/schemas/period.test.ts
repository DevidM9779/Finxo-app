import { describe, expect, it } from 'vitest';

import { HorizonSchema, PeriodSchema, StartMonthSchema } from '@/schemas/period';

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

describe('StartMonthSchema', () => {
  it.each(['2000-01', '2026-12', '2099-12'])('accepts %s (AC-3)', (month) => {
    expect(StartMonthSchema.parse(month)).toBe(month);
  });

  it.each([
    '2026-13',
    '2026-00',
    '2026-1',
    '26-12',
    '1999-12',
    '2100-01',
    '2026-12-24',
    ' 2026-12',
    202_612,
    null,
  ])('rejects %j (EC-7)', (month) => {
    expect(StartMonthSchema.safeParse(month).success).toBe(false);
  });
});
