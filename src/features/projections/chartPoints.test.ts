import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { projectionHorizon } from '@/engine/scenario/projectionHorizon';
import { addMonths } from '@/engine/startMonth/addMonths';
import { equityPoints, netWorthPoints } from '@/features/projections/chartPoints';
import { sampleProfile } from '@/schemas/__fixtures__/profile';
import type { Projection } from '@/schemas/projection';
import { runProjection } from '@/workers/runProjection';

const result = runProjection({ profile: sampleProfile, horizonPeriods: 325, seed: 1 });
if (!result.ok) {
  throw new Error(result.reason);
}
const p1 = result.projection;
const person = { startMonth: '2026-12', birthYear: 1986 };

/** A Projection as the chart points need it, with `horizon` rows. */
const emptyProjection = (horizon: number): Projection => {
  const [first] = p1.rows.nominal;
  if (!first) {
    throw new Error('P1 has no rows.');
  }
  const rows = Array.from({ length: horizon }, (_, period) => ({ ...first, period }));
  return { ...p1, rows: { nominal: rows, todaysDollars: rows } };
};

describe('netWorthPoints (AC-23)', () => {
  it('gives 29 points for sampleProfile, from today to December 2053', () => {
    const points = netWorthPoints(p1, 'todaysDollars', person);
    expect(points).toHaveLength(29);
    expect(points[0]).toEqual({
      period: null,
      month: '2026-12',
      year: 2026,
      age: 40,
      band: { p10: 17_100_000, p50: 17_100_000, p90: 17_100_000 },
    });
    expect(points[1]).toMatchObject({ period: 0, month: '2026-12' });
    expect(points[2]).toMatchObject({ period: 12, month: '2027-12', year: 2027, age: 41 });
    expect(points.at(-1)).toMatchObject({
      period: 324,
      month: '2053-12',
      year: 2053,
      age: 67,
      band: { p10: 195_651_361, p50: 249_429_195, p90: 340_271_578 },
    });
  });

  it('shows the chosen view', () => {
    expect(netWorthPoints(p1, 'nominal', person).at(-1)?.band.p50).toBe(555_420_776);
  });

  it('has two points for a Horizon of 1 (EC-2)', () => {
    const points = netWorthPoints(emptyProjection(1), 'nominal', person);
    expect(points.map(({ period, month }) => [period, month])).toEqual([
      [null, '2026-12'],
      [0, '2026-12'],
    ]);
  });

  it('ends a capped Horizon in November 2076 (EC-2)', () => {
    expect(projectionHorizon('2026-12', 2009, 67)).toBe(600);
    const points = netWorthPoints(emptyProjection(600), 'nominal', {
      startMonth: '2026-12',
      birthYear: 2009,
    });
    expect(points.at(-1)).toMatchObject({ period: 599, month: '2076-11' });
    expect(points.at(-2)).toMatchObject({ month: '2075-12' });
  });

  it('has points in order: today, every December, and the last Period', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 600 }),
        fc.integer({ min: 1, max: 12 }),
        (horizon, month) => {
          const startMonth = `2026-${String(month).padStart(2, '0')}`;
          const points = netWorthPoints(emptyProjection(horizon), 'nominal', {
            startMonth,
            birthYear: 1990,
          });
          const periods = points.slice(1).map(({ period }) => period ?? -1);
          expect(periods).toEqual(periods.toSorted((a, b) => a - b));
          expect(periods.at(-1)).toBe(horizon - 1);
          const decembers = Array.from({ length: horizon }, (_, period) => period).filter(
            (period) => addMonths(startMonth, period).endsWith('-12'),
          );
          expect(periods).toEqual([...new Set([...decembers, horizon - 1])]);
        },
      ),
    );
  });
});

describe('equityPoints', () => {
  it('goes from Equity today to Equity at the end (AC-10)', () => {
    const [home] = p1.equity;
    if (!home) {
      throw new Error('P1 has no Equity.');
    }
    const points = equityPoints(home, 'todaysDollars', person);
    expect(points).toHaveLength(29);
    expect(points[0]?.amount).toBe(12_500_000);
    expect(points.at(-1)?.amount).toBe(30_774_877);
  });
});
