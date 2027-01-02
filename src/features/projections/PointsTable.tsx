import type { ChartPoint } from '@/features/projections/chartPoints';

const pointLabel = ({ period, year, age }: ChartPoint) =>
  period === null ? 'Today' : `${String(year)}, ${String(age)}`;

/**
 * The points of a chart as a table, behind "Show as a table": for screen readers and exact amounts
 * (AC-23).
 */
export function PointsTable({
  caption,
  heading = 'Year, age',
  columns,
  rows,
}: {
  caption: string;
  /** What the rows are labelled with. */
  heading?: string;
  columns: readonly string[];
  /** A row is labelled with its point's year and age, or with a text of its own. */
  rows: readonly (({ point: ChartPoint } | { label: string }) & { values: readonly string[] })[];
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
              {heading}
            </th>
            {columns.map((column) => (
              <th key={column} scope="col" className="py-1 pl-1 text-right font-medium">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const label = 'label' in row ? row.label : pointLabel(row.point);
            return (
              <tr key={label} className="border-b border-border">
                <th scope="row" className="py-1 text-left font-normal">
                  {label}
                </th>
                {row.values.map((value, index) => (
                  <td key={columns[index]} className="py-1 pl-1 text-right wrap-break-word">
                    {value}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </details>
  );
}
