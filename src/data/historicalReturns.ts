import { HistoricalReturnsSchema, type HistoricalReturns } from '@/schemas/returns';

import json from './historicalReturns.json';

/**
 * The bundled HistoricalReturns: US stocks, bonds, cash and CPI-U, 1928–2025. See SOURCES.md.
 * The engine may not import data (ADR 0014), so callers pass this to `simulateGrowth`.
 */
export const historicalReturns: HistoricalReturns = HistoricalReturnsSchema.parse(json);
