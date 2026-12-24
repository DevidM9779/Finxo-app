/** A random number generator: each call returns the next value in [0, 1). */
export type Rng = () => number;

/** 2³²: the number of values a 32-bit integer can take. */
const UINT32_RANGE = 4_294_967_296;

/**
 * Creates a seeded RNG (mulberry32), so that the same seed always gives the same MarketPaths
 * (ADR 0005). It uses only 32-bit integer operations, which are exact in every JavaScript engine.
 * `seed` is an unsigned 32-bit integer. Not suitable for cryptography.
 */
export function createRng(seed: number): Rng {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / UINT32_RANGE;
  };
}
