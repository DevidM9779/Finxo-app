import { useId } from 'react';

import { equityPoints, type DollarView } from '@/features/projections/chartPoints';
import { EquityChart } from '@/features/projections/EquityChart';
import { PointsTable } from '@/features/projections/PointsTable';
import { endText } from '@/features/projections/projectionText';
import { formatWholeDollars } from '@/lib/format';
import type { FinancialProfile } from '@/schemas/profile';
import type { Projection } from '@/schemas/projection';

/** How much of each financed Asset is owned, today and over time (AC-21). */
export function EquitySection({
  projection,
  profile,
  view,
}: {
  projection: Projection;
  profile: FinancialProfile;
  view: DollarView;
}) {
  const headingId = useId();
  if (projection.equity.length === 0) {
    return null;
  }
  const person = { startMonth: profile.startMonth, birthYear: profile.birthYear ?? 0 };
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="text-lg font-semibold">
        Equity
      </h3>
      {projection.equity.map((equity) => {
        const name = profile.assets.find(({ id }) => id === equity.assetId)?.name ?? '';
        const points = equityPoints(equity, view, person);
        const end = points.at(-1);
        return (
          <div key={equity.assetId} className="flex min-w-0 flex-col gap-2">
            <h4 className="font-medium wrap-anywhere">{name}</h4>
            <p className="text-sm wrap-anywhere text-muted-foreground">
              The part of {name} you own: its value minus what you still owe.
            </p>
            {end ? (
              <p className="tabular-nums">
                {`${formatWholeDollars(equity.start)} today, ${formatWholeDollars(end.amount)} by ${endText(person.startMonth, projection.rows[view].length)}`}
              </p>
            ) : null}
            <EquityChart points={points} />
            <PointsTable
              caption={`Equity in ${name} over time`}
              columns={['Equity']}
              rows={points.map((point) => ({
                point,
                values: [formatWholeDollars(point.amount)],
              }))}
            />
          </div>
        );
      })}
    </section>
  );
}
