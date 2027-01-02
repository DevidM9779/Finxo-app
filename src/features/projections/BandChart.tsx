import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { cents } from '@/engine/money';
import { CHART_HEIGHT, Y_AXIS_PROPS } from '@/features/projections/chartAxis';
import type { BandPoint } from '@/features/projections/chartPoints';
import { formatWholeDollars } from '@/lib/format';
import { useElementWidth } from '@/lib/useElementWidth';

/**
 * A Band over time: the area from p10 to p90, and the median as a line, so the two differ by shape.
 * Screen readers get the table next to it instead.
 */
export function BandChart({
  points,
  zeroLine = false,
}: {
  points: readonly BandPoint[];
  /** A line at $0, for a Band of differences. */
  zeroLine?: boolean;
}) {
  const [ref, width] = useElementWidth();
  const data = points.map(({ band, year }, index) => ({
    index,
    year,
    range: [band.p10, band.p90],
    median: band.p50,
  }));
  const amount = (value: number) => formatWholeDollars(cents(value));
  return (
    <div ref={ref} aria-hidden="true" className="min-w-0 overflow-hidden">
      <ComposedChart width={width} height={CHART_HEIGHT} data={data} accessibilityLayer={false}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="index"
          tickLine={false}
          tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
          tickFormatter={(index: number) => String(points[index]?.year ?? '')}
          interval="preserveStartEnd"
          minTickGap={24}
        />
        <YAxis {...Y_AXIS_PROPS} />
        <Tooltip
          isAnimationActive={false}
          content={({ active, label }) => {
            const point = active ? points[Number(label)] : undefined;
            return point ? (
              <div className="rounded-md border border-border bg-popover p-2 text-xs text-popover-foreground shadow-sm">
                <p className="font-medium">{point.period === null ? 'Today' : point.year}</p>
                <p>Optimistic {amount(point.band.p90)}</p>
                <p>Median {amount(point.band.p50)}</p>
                <p>Pessimistic {amount(point.band.p10)}</p>
              </div>
            ) : null;
          }}
        />
        {zeroLine ? (
          <ReferenceLine y={0} stroke="var(--muted-foreground)" ifOverflow="extendDomain" />
        ) : null}
        <Area
          dataKey="range"
          stroke="none"
          fill="var(--node-income)"
          fillOpacity={0.2}
          isAnimationActive={false}
        />
        <Line
          dataKey="median"
          stroke="var(--node-income)"
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
      </ComposedChart>
    </div>
  );
}
