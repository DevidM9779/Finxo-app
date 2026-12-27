import { CartesianGrid, ComposedChart, Line, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';

import { cents } from '@/engine/money';
import { CHART_HEIGHT, Y_AXIS_PROPS } from '@/features/projections/chartAxis';
import type { AmountPoint } from '@/features/projections/chartPoints';
import { formatWholeDollars } from '@/lib/format';
import { useElementWidth } from '@/lib/useElementWidth';

/** Equity over time, as one line. Screen readers get the table next to it instead. */
export function EquityChart({ points }: { points: readonly AmountPoint[] }) {
  const [ref, width] = useElementWidth();
  const data = points.map(({ amount }, index) => ({ index, amount }));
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
        {/* Below this line, more is owed than the Asset is worth. */}
        <ReferenceLine y={0} stroke="var(--muted-foreground)" />
        <Tooltip
          isAnimationActive={false}
          content={({ active, label }) => {
            const point = active ? points[Number(label)] : undefined;
            return point ? (
              <div className="rounded-md border border-border bg-popover p-2 text-xs text-popover-foreground shadow-sm">
                <p className="font-medium">{point.period === null ? 'Today' : point.year}</p>
                <p>{formatWholeDollars(cents(point.amount))}</p>
              </div>
            ) : null;
          }}
        />
        <Line
          dataKey="amount"
          stroke="var(--node-account)"
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
      </ComposedChart>
    </div>
  );
}
