import { afterEach, describe, expect, it, vi } from 'vitest';

import { formatMonth, startMonthOf } from '@/lib/startMonth';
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

describe('formatMonth', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ['2026-12', 'December 2026'],
    ['2000-01', 'January 2000'],
    ['2099-12', 'December 2099'],
  ])('writes %s as "%s"', (month, expected) => {
    expect(formatMonth(month)).toBe(expected);
  });

  it.each([
    ['America/Los_Angeles', 480],
    ['Pacific/Kiritimati', -840],
  ])('gives the same month in %s', (timeZone, offset) => {
    vi.stubEnv('TZ', timeZone);
    // Shows that the time zone really changed.
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(offset);
    expect(formatMonth('2026-12')).toBe('December 2026');
    expect(formatMonth('2000-01')).toBe('January 2000');
  });
});
