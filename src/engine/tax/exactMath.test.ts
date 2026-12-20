import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { addExact, mulExact } from './exactMath';

describe('mulExact / addExact', () => {
  it('multiplies and adds safe integers exactly', () => {
    expect(mulExact(6_000_000, 620)).toBe(3_720_000_000);
    expect(addExact(3_720_000_000, 870_000_000)).toBe(4_590_000_000);
  });

  it('throws a RangeError instead of losing precision', () => {
    expect(() => mulExact(Number.MAX_SAFE_INTEGER, 12)).toThrow(RangeError);
    expect(() => addExact(Number.MAX_SAFE_INTEGER, 1)).toThrow(RangeError);
  });

  it('always returns a safe integer or throws', () => {
    fc.assert(
      fc.property(fc.maxSafeNat(), fc.integer({ min: 0, max: 10_000 }), (a, b) => {
        let product: number | undefined;
        try {
          product = mulExact(a, b);
        } catch (error) {
          expect(error).toBeInstanceOf(RangeError);
          expect(Number.isSafeInteger(a * b)).toBe(false);
          return;
        }
        expect(Number.isSafeInteger(product)).toBe(true);
        expect(product).toBe(a * b);
      }),
    );
  });
});
