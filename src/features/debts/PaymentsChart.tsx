import { Area, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from 'recharts';

import { addMonths } from '@/engine/startMonth/addMonths';
import { ChartLegend } from '@/features/debts/ChartLegend';
import { CHART_HEIGHT, Y_AXIS_PROPS } from '@/features/projections/chartAxis';
import { useElementWidth } from '@/lib/useElementWidth';
import type { DebtInsightRow } from '@/schemas/debtInsight';

const PARTS = [
  { key: 'interest', label: 'Interest', color: 'var(--node-shortfall)' },
  { key: 'principal', label: 'Principal', color: 'var(--node-debt)' },
  { key: 'extra', label: 'Extra', color: 'var(--node-account)' },
] as const;

/**
 * Every payment of a loan, split into interest, principal and extra, with the interest without the
 * extra payment as a dashed line. Screen readers get the table next to it instead.
 */
export function PaymentsChart({
  rows,
  without,
  startMonth,
}: {
  rows: readonly DebtInsightRow[];
  /** The rows without the extra payment, when `rows` are with it. */
  without: readonly DebtInsightRow[] | null;
  startMonth: string;
}) {
  const [ref, width] = useElementWidth();
  const data = Array.from({ length: Math.max(rows.length, without?.length ?? 0) }, (_, index) => ({
    index,
    interest: rows[index]?.interest ?? 0,
    principal: rows[index]?.principal ?? 0,
    extra: rows[index]?.extra ?? 0,
    without: without?.[index]?.interest ?? 0,
  }));
  return (
    <div>
      <div ref={ref} aria-hidden="true" className="min-w-0 overflow-hidden">
        <ComposedChart width={width} height={CHART_HEIGHT} data={data} accessibilityLayer={false}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="index"
            tickLine={false}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
            tickFormatter={(index: number) => addMonths(startMonth, index).slice(0, 4)}
            interval="preserveStartEnd"
            minTickGap={24}
          />
          <YAxis {...Y_AXIS_PROPS} />
          {PARTS.map(({ key, color }) => (
            <Area
              key={key}
              dataKey={key}
              stackId="payment"
              stroke={color}
              fill={color}
              fillOpacity={0.5}
              isAnimationActive={false}
            />
          ))}
          {without ? (
            <Line
              dataKey="without"
              stroke="var(--foreground)"
              strokeDasharray="4 4"
              dot={false}
              isAnimationActive={false}
            />
          ) : null}
        </ComposedChart>
      </div>
      <ChartLegend
        entries={[
          ...PARTS.filter(({ key }) => key !== 'extra' || without !== null),
          ...(without
            ? [{ label: 'Interest without extra', color: 'var(--foreground)', dash: '4 4' }]
            : []),
        ]}
      />
    </div>
  );
}
