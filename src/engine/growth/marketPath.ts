import type { Rng } from './rng';

/**
 * Every MarketPath covers the longest possible Horizon (50 years), whatever Horizon is simulated.
 * A shorter Horizon therefore sees the first years of the same market history (AC-16).
 */
export const MARKET_PATH_YEARS = 50;

/**
 * Samples one MarketPath: 50 indexes into the years of HistoricalReturns, in blocks of
 * `blockYears` consecutive years (block bootstrap, ADR 0011). A block that reaches the last year
 * wraps around to the first, so every year is equally likely (ADR 0019). The last block is cut so
 * that the path has exactly 50 years.
 */
export function sampleMarketPath(rng: Rng, yearCount: number, blockYears: number): number[] {
  const path: number[] = [];
  while (path.length < MARKET_PATH_YEARS) {
    const start = Math.floor(rng() * yearCount);
    for (let offset = 0; offset < blockYears; offset += 1) {
      path.push((start + offset) % yearCount);
    }
  }
  return path.slice(0, MARKET_PATH_YEARS);
}
