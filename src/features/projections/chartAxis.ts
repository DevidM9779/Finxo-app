import { cents } from '@/engine/money';
import { formatCompactDollars } from '@/lib/format';

/** What both charts share. */
export const CHART_HEIGHT = 220;

export const Y_AXIS_PROPS = {
  width: 56,
  tickLine: false,
  axisLine: false,
  tick: { fill: 'var(--muted-foreground)', fontSize: 12 },
  // Ticks are round numbers of Cents. An axis never needs the fraction of one.
  tickFormatter: (value: number) => formatCompactDollars(cents(Math.trunc(value))),
};
