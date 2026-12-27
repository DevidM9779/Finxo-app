import type { ChartPoint } from '@/features/projections/chartPoints';

/**
 * The points of a chart as a table, behind "Show as a table": for screen readers and exact amounts
 * (AC-23).
 */
export function PointsTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: readonly string[];
  rows: readonly { point: ChartPoint; values: readonly string[] }[];
}) {
  return (
    <details>
      <summary className="min-h-11 cursor-pointer content-center rounded-md font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        Show as a table
      </summary>
      <table className="w-full text-xs tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border text-muted-foreground">
            <th scope="col" className="py-1 text-left font-medium">
              Year, age
            </th>
            {columns.map((column) => (
              <th key={column} scope="col" className="py-1 pl-1 text-right font-medium">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ point, values }) => (
            <tr key={point.period ?? 'today'} className="border-b border-border">
              <th scope="row" className="py-1 text-left font-normal">
                {point.period === null ? 'Today' : `${String(point.year)}, ${String(point.age)}`}
              </th>
              {values.map((value, index) => (
                <td key={columns[index]} className="py-1 pl-1 text-right wrap-anywhere">
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
