import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { growthIndex, twelfthRoot } from './growthIndex';

/** |actual / expected − 1| */
const relativeError = (actual: number, expected: number) => Math.abs(actual / expected - 1);

function twelfthPower(x: number): number {
  const cubed = x * x * x;
  const sixth = cubed * cubed;
  return sixth * sixth;
}

const arbitraryRateBps = fc.integer({ min: 0, max: 2_000 });

describe('twelfthRoot', () => {
  it('golden: the twelfth root of 1 is exactly 1', () => {
    expect(twelfthRoot(1)).toBe(1);
  });

  it('golden: 1.06^(1/12) = 1.004867550565… (closed form)', () => {
    expect(relativeError(twelfthRoot(1.06), 1.004867550565343)).toBeLessThan(1e-14);
  });

  it('its twelfth power gives x back, for x from 0.2 to 3 (property)', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.2, max: 3, noNaN: true }), (x) => {
        expect(relativeError(twelfthPower(twelfthRoot(x)), x)).toBeLessThan(1e-13);
      }),
    );
  });
});

describe('growthIndex', () => {
  it('golden: 3% a year is 1.03 after 12 months (closed form)', () => {
    expect(growthIndex(300, 12)).toBe(1.03);
  });

  it('golden: 3% a year is 1.03³⁰ = 2.427262471… after 360 months (closed form)', () => {
    expect(relativeError(growthIndex(300, 360), 2.42726247118966)).toBeLessThan(1e-12);
  });

  it('is exactly 1 at 0 months or 0 bps (property)', () => {
    fc.assert(
      fc.property(arbitraryRateBps, fc.integer({ min: 0, max: 600 }), (rateBps, months) => {
        expect(growthIndex(rateBps, 0)).toBe(1);
        expect(growthIndex(0, months)).toBe(1);
      }),
    );
  });

  it('never decreases with months (property)', () => {
    fc.assert(
      fc.property(arbitraryRateBps, fc.integer({ min: 0, max: 599 }), (rateBps, months) => {
        expect(growthIndex(rateBps, months + 1)).toBeGreaterThanOrEqual(
          growthIndex(rateBps, months),
        );
      }),
    );
  });
});
