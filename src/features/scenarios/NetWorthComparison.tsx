import { useId } from 'react';

import { cents } from '@/engine/money';
import { BandChart } from '@/features/projections/BandChart';
import { netWorthPoints, type DollarView } from '@/features/projections/chartPoints';
import { PointsTable } from '@/features/projections/PointsTable';
import { horizonText } from '@/features/projections/projectionText';
import { formatSignedWholeDollars, formatWholeDollars } from '@/lib/format';
import type { Comparison } from '@/schemas/comparison';
import type { FinancialProfile } from '@/schemas/profile';

const PERCENTILES = [
  {
    key: 'p10',
    name: 'Pessimistic',
    meaning: '1 in 10 simulations ended lower',
    gapMeaning: '1 in 10 simulations had a lower difference',
  },
  {
    key: 'p50',
    name: 'Median',
    meaning: 'half ended lower, half higher',
    gapMeaning: 'half lower, half higher',
  },
  {
    key: 'p90',
    name: 'Optimistic',
    meaning: '1 in 10 ended higher',
    gapMeaning: '1 in 10 had a higher one',
  },
] as const;

const NO_GAP = { p10: cents(0), p50: cents(0), p90: cents(0) };

/** Net worth at the end without and with the Changes, and the NetWorthGap over time (AC-17). */
export function NetWorthComparison({
  comparison,
  profile,
  view,
}: {
  comparison: Comparison;
  profile: FinancialProfile;
  view: DollarView;
}) {
  const headingId = useId();
  const gapId = useId();
  // A Comparison exists only for a profile with a birth year.
  const birthYear = profile.birthYear ?? 0;
  const before = comparison.baseline.rows[view].at(-1);
  const after = comparison.scenario.rows[view].at(-1);
  const gap = comparison.netWorthGap[view];
  const lastGap = gap.at(-1);
  if (!before || !after || !lastGap) {
    return null;
  }
  // The dates of the Projection's chart, with the gap as the Band. It starts at 0 today.
  const points = netWorthPoints(comparison.scenario, view, {
    startMonth: profile.startMonth,
    birthYear,
  }).map((point) => ({
    ...point,
    band: point.period === null ? NO_GAP : (gap[point.period] ?? NO_GAP),
  }));
  const { heading } = horizonText(
    profile.startMonth,
    gap.length,
    birthYear,
    profile.assumptions.targetAge,
  );
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h4 id={headingId} className="text-lg font-semibold">
        Net worth
      </h4>
      <p>{heading}</p>
      <table className="w-full text-sm tabular-nums">
        <caption className="sr-only">Net worth at the end</caption>
        <thead>
          <tr className="border-b border-border text-muted-foreground">
            <th scope="col" className="py-1 text-left font-medium">
              <span className="sr-only">Simulations</span>
            </th>
            <th scope="col" className="py-1 pl-2 text-right font-medium">
              No changes
            </th>
            <th scope="col" className="py-1 pl-2 text-right font-medium">
              With changes
            </th>
          </tr>
        </thead>
        <tbody>
          {PERCENTILES.map(({ key, name, meaning }) => (
            <tr key={key} className="border-b border-border">
              <th scope="row" className="py-1 text-left font-normal">
                <span className="block font-medium">{name}</span>
                <span className="block text-xs text-muted-foreground">{meaning}</span>
              </th>
              <td className="py-1 pl-2 text-right wrap-break-word">
                {formatWholeDollars(before.netWorth[key])}
              </td>
              <td className="py-1 pl-2 text-right font-semibold wrap-break-word">
                {formatWholeDollars(after.netWorth[key])}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div>
        <p id={gapId} className="font-medium">
          Difference in net worth, with each simulated market compared with itself
        </p>
        <ul aria-labelledby={gapId} className="mt-1 flex flex-col gap-1">
          {PERCENTILES.map(({ key, name, gapMeaning }) => (
            <li key={key} className="flex items-baseline justify-between gap-x-3">
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">{name}</span>
                <span className="text-sm text-muted-foreground">{gapMeaning}</span>
              </span>
              <span className="ml-auto shrink-0 text-lg font-semibold tabular-nums">
                {formatSignedWholeDollars(lastGap[key])}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-1 text-sm text-muted-foreground">
          These aren&apos;t the differences between the rows above, because the middle market of one
          side isn&apos;t always the middle market of the other.
        </p>
      </div>
      <BandChart points={points} zeroLine />
      <PointsTable
        caption="Difference in net worth over time"
        columns={PERCENTILES.map(({ name }) => name)}
        rows={points.map((point) => ({
          point,
          values: PERCENTILES.map(({ key }) => formatSignedWholeDollars(point.band[key])),
        }))}
      />
    </section>
  );
}
