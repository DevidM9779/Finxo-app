import { describe, expect, it } from 'vitest';

import { startMonthOf } from '@/lib/startMonth';
import { StartMonthSchema } from '@/schemas/period';

describe('startMonthOf', () => {
  it.each([
    ['the first minute of January', new Date(2026, 0, 1, 0, 0), '2026-01'],
    ['the last minute of January', new Date(2026, 0, 31, 23, 59), '2026-01'],
    ['the last minute of December', new Date(2026, 11, 31, 23, 59), '2026-12'],
    ['a two-digit month', new Date(2027, 9, 15), '2027-10'],
  ])('%s, in local time', (_label, date, month) => {
    expect(startMonthOf(date)).toBe(month);
    expect(StartMonthSchema.safeParse(month).success).toBe(true);
  });
});
