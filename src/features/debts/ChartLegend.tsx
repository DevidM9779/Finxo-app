/** What each line or area of a chart is, with its color and dash. */
export function ChartLegend({
  entries,
}: {
  entries: readonly { label: string; color: string; dash?: string | undefined }[];
}) {
  return (
    <ul aria-hidden="true" className="flex flex-wrap justify-center gap-x-4 text-xs">
      {entries.map(({ label, color, dash }) => (
        <li key={label} className="flex items-center gap-1">
          <svg width="24" height="8">
            <line
              x1="0"
              y1="4"
              x2="24"
              y2="4"
              stroke={color}
              strokeWidth="3"
              strokeDasharray={dash}
            />
          </svg>
          {label}
        </li>
      ))}
    </ul>
  );
}
