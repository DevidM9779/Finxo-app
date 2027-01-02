import { CartesianGrid, ComposedChart, Line, XAxis, YAxis } from 'recharts';

import { addMonths } from '@/engine/startMonth/addMonths';
import { ChartLegend } from '@/features/debts/ChartLegend';
import { CHART_HEIGHT, Y_AXIS_PROPS } from '@/features/projections/chartAxis';
import { useElementWidth } from '@/lib/useElementWidth';
import type { DebtInsightRow } from '@/schemas/debtInsight';

export interface BalancePlan {
  label: string;
  rows: readonly DebtInsightRow[];
}

/** Told apart by dash and label, not only by color. */
const STYLES = {
  'Minimum only': { color: 'var(--node-shortfall)', dash: '2 3' },
  Now: { color: 'var(--node-debt)', dash: '8 4' },
  'With extra': { color: 'var(--node-account)', dash: undefined },
} as Record<string, { color: string; dash: string | undefined }>;

const styleOf = (label: string) => STYLES[label] ?? { color: 'var(--node-debt)', dash: undefined };

/** What is still owed over time, one line per plan. Screen readers get the table instead. */
export function BalanceChart({
  plans,
  startMonth,
}: {
  plans: readonly BalancePlan[];
  startMonth: string;
}) {
  const [ref, width] = useElementWidth();
  const length = Math.max(...plans.map(({ rows }) => rows.length));
  const data = Array.from({ length }, (_, index) => ({
    index,
    ...Object.fromEntries(plans.map(({ label, rows }) => [label, rows[index]?.balance ?? 0])),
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
          {plans.map(({ label }) => (
            <Line
              key={label}
              dataKey={label}
              stroke={styleOf(label).color}
              strokeDasharray={styleOf(label).dash}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
          ))}
        </ComposedChart>
      </div>
      <ChartLegend entries={plans.map(({ label }) => ({ label, ...styleOf(label) }))} />
    </div>
  );
}
