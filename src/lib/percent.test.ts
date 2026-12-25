import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { bpsToPercentString, parsePercent } from '@/lib/percent';

describe('parsePercent', () => {
  it.each([
    ['0', 0],
    ['5', 500],
    ['5.2', 520],
    ['5.25', 525],
    ['0.05', 5],
    ['20', 2_000],
    ['5%', 500],
    [' 5.25 % ', 525],
  ])('reads "%s" as %d bps', (input, bps) => {
    expect(parsePercent(input)).toBe(bps);
  });

  it.each(['', ' ', '5.125', '-1', 'abc', '1,5', '.5', '5.', '%', '1e2', '9'.repeat(20)])(
    'returns null for "%s"',
    (input) => {
      expect(parsePercent(input)).toBeNull();
    },
  );
});

describe('bpsToPercentString', () => {
  it.each([
    [0, '0'],
    [5, '0.05'],
    [500, '5'],
    [520, '5.2'],
    [525, '5.25'],
    [2_000, '20'],
    [10_000, '100'],
  ])('writes %d bps as "%s"', (bps, expected) => {
    expect(bpsToPercentString(bps)).toBe(expected);
  });

  it('is read back as the same rate', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000 }), (bps) => {
        expect(parsePercent(bpsToPercentString(bps))).toBe(bps);
      }),
    );
  });
});
