import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { marketPathGoldens } from '@/engine/__fixtures__/growth';
import { MAX_HORIZON_PERIODS } from '@/schemas/period';

import { MARKET_PATH_YEARS, sampleMarketPath } from './marketPath';
import { createRng } from './rng';

describe('sampleMarketPath', () => {
  it.each(marketPathGoldens)(
    'golden $id: seed $seed gives the reference year indexes',
    ({ seed, yearCount, blockYears, firstIndexes }) => {
      const rng = createRng(seed);
      for (const expected of firstIndexes) {
        const path = sampleMarketPath(rng, yearCount, blockYears);
        expect(path.slice(0, expected.length)).toEqual(expected);
      }
    },
  );

  it('covers the longest Horizon the schema accepts (EC-2)', () => {
    // If the Horizon cap is raised, MARKET_PATH_YEARS must grow with it.
    expect(MARKET_PATH_YEARS * 12).toBeGreaterThanOrEqual(MAX_HORIZON_PERIODS);
  });

  it('wraps from the last year of the dataset to the first (EC-9)', () => {
    const path = sampleMarketPath(() => 0.995, 98, 5);
    expect(path.slice(0, 5)).toEqual([97, 0, 1, 2, 3]);
  });

  it('cuts the last block when blockYears does not divide 50 (EC-10)', () => {
    // 16 whole 3-year blocks cover 48 years, so the 17th block is cut to 2.
    const path = sampleMarketPath(() => 0, 98, 3);
    expect(path).toHaveLength(50);
    expect(path.slice(45)).toEqual([0, 1, 2, 0, 1]);
  });

  it('always has 50 valid years, consecutive within each block (property, EC-2, EC-10)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 4_294_967_295 }),
        fc.integer({ min: 20, max: 120 }),
        fc.integer({ min: 1, max: 20 }),
        (seed, yearCount, blockYears) => {
          const path = sampleMarketPath(createRng(seed), yearCount, blockYears);
          expect(path).toHaveLength(MARKET_PATH_YEARS);
          path.forEach((yearIndex, i) => {
            expect(Number.isInteger(yearIndex)).toBe(true);
            expect(yearIndex).toBeGreaterThanOrEqual(0);
            expect(yearIndex).toBeLessThan(yearCount);
            const previous = path[i - 1];
            if (previous !== undefined && i % blockYears !== 0) {
              expect(yearIndex).toBe((previous + 1) % yearCount);
            }
          });
        },
      ),
    );
  });
});
