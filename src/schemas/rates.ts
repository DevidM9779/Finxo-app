import { z } from 'zod';

/**
 * A rate in basis points (ADR 0004): a whole number, 1% = 100 bps.
 * Used for APRs, returns, inflation and tax rates. The engine converts to decimals internally.
 */
export const BasisPointsSchema = z
  .number({ error: 'Rate must be a whole number of basis points (1% = 100).' })
  .int({ error: 'Rate must be a whole number of basis points (1% = 100).' })
  .nonnegative({ error: 'Rate must be zero or more.' });
