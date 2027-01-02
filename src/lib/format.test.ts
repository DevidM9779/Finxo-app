import { describe, expect, it } from 'vitest';

import { cents } from '@/engine/money';
import {
  formatCents,
  formatCompactDollars,
  formatDateTime,
  formatWholeDollars,
} from '@/lib/format';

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

describe('formatWholeDollars', () => {
  it.each([
    [195_651_361, '$1,956,514'],
    [-580_498, '-$5,805'],
    [0, '$0'],
    [-20, '$0'],
  ])('formats %d cents as %s', (amount, expected) => {
    expect(formatWholeDollars(cents(amount))).toBe(expected);
  });
});

describe('formatCompactDollars', () => {
  it.each([
    [200_000_000, '$2M'],
    [25_000_000, '$250K'],
    [-200_000_000, '-$2M'],
    [0, '$0'],
  ])('formats %d cents as %s', (amount, expected) => {
    expect(formatCompactDollars(cents(amount))).toBe(expected);
  });
});

describe('formatDateTime (spec 009: AC-10, EC-8)', () => {
  // Some browsers put a narrow no-break space before "PM".
  const words = (iso: string, timeZone: string) =>
    formatDateTime(iso, timeZone).replace(/\s/g, ' ');

  it.each([
    ['2026-12-24T18:30:15.250Z', 'UTC', 'December 24, 2026 at 6:30 PM'],
    ['2026-12-24T18:30:15.250Z', 'America/New_York', 'December 24, 2026 at 1:30 PM'],
    ['1970-01-01T00:00:00.000Z', 'UTC', 'January 1, 1970 at 12:00 AM'],
    ['2099-12-31T23:59:00.000Z', 'UTC', 'December 31, 2099 at 11:59 PM'],
  ])('writes %s in %s as %s', (iso, timeZone, expected) => {
    expect(words(iso, timeZone)).toBe(expected);
  });
});
