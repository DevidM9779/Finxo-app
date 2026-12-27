import { cents, type Cents } from '@/engine/money';
import { addMonths } from '@/engine/startMonth/addMonths';
import type { SignedBand } from '@/schemas/growth';
import type { Projection } from '@/schemas/projection';

/** Today's dollars or Nominal. */
export type DollarView = keyof Projection['rows'];

/** Whose Projection it is, as far as the dates need it. */
export interface ProjectionPerson {
  startMonth: string;
  birthYear: number;
}

export interface ChartPoint {
  /** `null` is today, before Period 0. */
  period: number | null;
  /** YYYY-MM */
  month: string;
  year: number;
  /** The age reached in that year: only the birth year is known. */
  age: number;
}

export interface BandPoint extends ChartPoint {
  band: SignedBand;
}

export interface AmountPoint extends ChartPoint {
  amount: Cents;
}

/** One point for today, one for each December and one for the last Period (AC-23). */
function chartPoints(
  { startMonth, birthYear }: ProjectionPerson,
  horizonPeriods: number,
): ChartPoint[] {
  const point = (period: number | null): ChartPoint => {
    const month = addMonths(startMonth, period ?? 0);
    const year = Number(month.slice(0, 4));
    return { period, month, year, age: year - birthYear };
  };
  const periods = Array.from({ length: horizonPeriods }, (_, period) => period).filter(
    (period) => period === horizonPeriods - 1 || addMonths(startMonth, period).endsWith('-12'),
  );
  return [point(null), ...periods.map(point)];
}

/** `items[period]`, which must exist: a missing one is a bug, never a silent 0. */
function at<T>(items: readonly T[], period: number): T {
  const item = items[period];
  if (item === undefined) {
    throw new RangeError('Period is outside the Projection.');
  }
  return item;
}

export function netWorthPoints(
  projection: Projection,
  view: DollarView,
  person: ProjectionPerson,
): BandPoint[] {
  const rows = projection.rows[view];
  const today = cents(projection.startingNetWorth);
  return chartPoints(person, rows.length).map((point) => ({
    ...point,
    band:
      point.period === null
        ? { p10: today, p50: today, p90: today }
        : at(rows, point.period).netWorth,
  }));
}

export function equityPoints(
  { start, series }: Projection['equity'][number],
  view: DollarView,
  person: ProjectionPerson,
): AmountPoint[] {
  return chartPoints(person, series[view].length).map((point) => ({
    ...point,
    amount: point.period === null ? start : at(series[view], point.period),
  }));
}
