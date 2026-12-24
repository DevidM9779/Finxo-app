import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createRng } from './rng';

const MAX_SEED = 4_294_967_295;
const arbitrarySeed = fc.integer({ min: 0, max: MAX_SEED });

function take(seed: number, count: number): number[] {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => rng());
}

describe('createRng', () => {
  it('golden: seed 1 gives the reference sequence (AC-15)', () => {
    // Reference: `rng()` in the Python script in the header of __fixtures__/growth.ts.
    expect(take(1, 3)).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
  });

  it('gives values in [0, 1), and equal seeds give equal sequences (property, AC-15)', () => {
    fc.assert(
      fc.property(arbitrarySeed, (seed) => {
        const values = take(seed, 50);
        expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
        expect(take(seed, 50)).toEqual(values);
      }),
    );
  });

  it.each([0, MAX_SEED])('seed %d works and does not repeat one value', (seed) => {
    const values = take(seed, 20);
    expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
    expect(new Set(values).size).toBe(20);
  });

  it('generators do not share state', () => {
    const first = createRng(7);
    const second = createRng(7);
    first();
    first();
    expect(second()).toBe(take(7, 1)[0]);
  });
});
