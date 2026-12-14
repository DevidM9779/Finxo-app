import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  addCents,
  cents,
  centsToDollarString,
  isCents,
  parseDollars,
  roundCents,
  subtractCents,
} from './money';

/** Any value that is a valid `Cents` amount. */
const anyCents = fc.maxSafeInteger().map(cents);
/** Cents small enough that adding or subtracting two of them stays in the safe range. */
const halfRangeCents = fc.maxSafeInteger().map((n) => cents(Math.trunc(n / 2)));
/** Fractional amounts whose rounding stays in the safe range. */
const roundableAmount = fc.double({ min: -(2 ** 52), max: 2 ** 52, noNaN: true });

describe('isCents / cents', () => {
  it('accepts safe integers', () => {
    expect(isCents(0)).toBe(true);
    expect(isCents(-1999)).toBe(true);
    expect(isCents(Number.MAX_SAFE_INTEGER)).toBe(true);
  });

  it('rejects non-integers, unsafe integers and non-numbers', () => {
    for (const value of [0.5, Number.NaN, Infinity, 2 ** 53, '100', null, undefined]) {
      expect(isCents(value)).toBe(false);
    }
  });

  it('throws on anything that is not a safe integer', () => {
    expect(() => cents(2 ** 53)).toThrow(RangeError);
    expect(() => cents(1.5)).toThrow(RangeError);
    expect(() => cents(Number.NaN)).toThrow(RangeError);
  });

  it('normalizes -0 to 0', () => {
    expect(Object.is(cents(-0), 0)).toBe(true);
  });
});

describe('roundCents', () => {
  it.each([
    [0, 0],
    [2.4999, 2],
    [2.5, 3],
    [-2.5, -3],
    [0.5, 1],
    [-0.5, -1],
    [-0.4, 0],
    [1999.5, 2000],
    [104.16666666666667, 104],
  ])('rounds %d to %d (half away from zero)', (input, expected) => {
    expect(roundCents(input)).toBe(expected);
  });

  it('never returns -0', () => {
    expect(Object.is(roundCents(-0.2), 0)).toBe(true);
  });

  it('throws on non-finite input or results outside the safe range', () => {
    expect(() => roundCents(Number.NaN)).toThrow(RangeError);
    expect(() => roundCents(Infinity)).toThrow(RangeError);
    expect(() => roundCents(2 ** 60)).toThrow(RangeError);
  });

  it('always returns a safe integer', () => {
    fc.assert(
      fc.property(roundableAmount, (x) => {
        expect(Number.isSafeInteger(roundCents(x))).toBe(true);
      }),
    );
  });

  it('moves the amount by at most half a cent', () => {
    fc.assert(
      fc.property(roundableAmount, (x) => {
        expect(Math.abs(roundCents(x) - x)).toBeLessThanOrEqual(0.5);
      }),
    );
  });

  it('leaves whole cents unchanged', () => {
    fc.assert(
      fc.property(anyCents, (c) => {
        expect(roundCents(c)).toBe(c);
      }),
    );
  });

  it('is symmetric around zero', () => {
    fc.assert(
      fc.property(roundableAmount, (x) => {
        expect(roundCents(-x)).toBe(subtractCents(cents(0), roundCents(x)));
      }),
    );
  });

  it('is monotonic', () => {
    fc.assert(
      fc.property(roundableAmount, roundableAmount, (a, b) => {
        const [low, high] = a <= b ? [a, b] : [b, a];
        expect(roundCents(low)).toBeLessThanOrEqual(roundCents(high));
      }),
    );
  });
});

describe('addCents / subtractCents', () => {
  it('adds and subtracts exactly', () => {
    expect(addCents(cents(1999), cents(1))).toBe(2000);
    expect(subtractCents(cents(500_000), cents(150_050))).toBe(349_950);
    expect(subtractCents(cents(100), cents(250))).toBe(-150);
  });

  it('throws when the result leaves the safe range', () => {
    expect(() => addCents(cents(Number.MAX_SAFE_INTEGER), cents(1))).toThrow(RangeError);
    expect(() => subtractCents(cents(Number.MIN_SAFE_INTEGER), cents(1))).toThrow(RangeError);
  });

  it('subtracting then adding back returns the original amount', () => {
    fc.assert(
      fc.property(halfRangeCents, halfRangeCents, (a, b) => {
        const difference = subtractCents(a, b);
        expect(Number.isSafeInteger(difference)).toBe(true);
        expect(addCents(difference, b)).toBe(a);
      }),
    );
  });
});

describe('parseDollars', () => {
  it.each([
    ['0', 0],
    ['19.99', 1999],
    ['19.9', 1990],
    ['1234', 123_400],
    ['1,234.56', 123_456],
    ['$1,234.56', 123_456],
    ['  5000  ', 500_000],
    ['1,000,000', 100_000_000],
    ['-12.30', -1230],
    ['-$0.05', -5],
    ['0.01', 1],
    ['007.50', 750],
    ['90071992547409.91', Number.MAX_SAFE_INTEGER],
  ])('parses %j as %j cents', (input, expected) => {
    expect(parseDollars(input)).toBe(expected);
  });

  it.each([
    '',
    ' ',
    'abc',
    '1.005',
    '1,23',
    '1,2345',
    '12,34.5',
    '.5',
    '1e3',
    '19.',
    '--1',
    '$',
    '1 000',
    '90071992547409.92',
  ])('rejects %j', (input) => {
    expect(parseDollars(input)).toBeNull();
  });

  it('turns -0 into 0', () => {
    expect(Object.is(parseDollars('-0.00'), 0)).toBe(true);
  });
});

describe('centsToDollarString', () => {
  it.each([
    [0, '0.00'],
    [5, '0.05'],
    [-5, '-0.05'],
    [1999, '19.99'],
    [123_456, '1234.56'],
    [-349_950, '-3499.50'],
    [Number.MAX_SAFE_INTEGER, '90071992547409.91'],
  ])('formats %d cents as %j', (amount, expected) => {
    expect(centsToDollarString(cents(amount))).toBe(expected);
  });

  it('round-trips with parseDollars for every Cents amount', () => {
    fc.assert(
      fc.property(anyCents, (c) => {
        expect(parseDollars(centsToDollarString(c))).toBe(c);
      }),
    );
  });
});
