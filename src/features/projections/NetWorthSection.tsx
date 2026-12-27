import { useId } from 'react';
import { Link } from 'react-router';

import { BandChart } from '@/features/projections/BandChart';
import { netWorthPoints, type DollarView } from '@/features/projections/chartPoints';
import { PointsTable } from '@/features/projections/PointsTable';
import { horizonText, spareCashText } from '@/features/projections/projectionText';
import { LINK_CLASS } from '@/features/projections/styles';
import { formatWholeDollars } from '@/lib/format';
import type { Band, SignedBand } from '@/schemas/growth';
import type { FinancialProfile } from '@/schemas/profile';
import type { Projection } from '@/schemas/projection';

const PERCENTILES = [
  { key: 'p10', name: 'Pessimistic', meaning: '1 in 10 simulations ended lower' },
  { key: 'p50', name: 'Median', meaning: 'half ended lower, half higher' },
  { key: 'p90', name: 'Optimistic', meaning: '1 in 10 ended higher' },
] as const;

const bandText = ({ p10, p50, p90 }: Band | SignedBand) =>
  [p10, p50, p90].map((amount) => formatWholeDollars(amount)).join(' / ');

/** Net worth today and at the end of the Horizon, over time, and what it is made of. */
export function NetWorthSection({
  projection,
  profile,
  view,
}: {
  projection: Projection;
  profile: FinancialProfile;
  view: DollarView;
}) {
  const headingId = useId();
  const bandId = useId();
  const partsId = useId();
  // The Projection exists only for a profile with a birth year.
  const birthYear = profile.birthYear ?? 0;
  const rows = projection.rows[view];
  const last = rows.at(-1);
  if (!last) {
    return null;
  }
  const points = netWorthPoints(projection, view, { startMonth: profile.startMonth, birthYear });
  const { heading } = horizonText(
    profile.startMonth,
    rows.length,
    birthYear,
    profile.assumptions.targetAge,
  );
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="text-lg font-semibold">
        Net worth
      </h3>
      <p className="flex justify-between gap-3">
        <span>Today</span>
        <span className="font-medium tabular-nums">
          {formatWholeDollars(projection.startingNetWorth)}
        </span>
      </p>
      <div>
        <p id={bandId}>{heading}</p>
        <ul aria-label="Net worth at the end" className="mt-1 flex flex-col gap-1">
          {PERCENTILES.map(({ key, name, meaning }) => (
            <li key={key} className="flex items-baseline justify-between gap-x-3">
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">{name}</span>
                <span className="text-sm text-muted-foreground">{meaning}</span>
              </span>
              <span className="ml-auto text-lg font-semibold wrap-anywhere tabular-nums">
                {formatWholeDollars(last.netWorth[key])}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <BandChart points={points} />
      <PointsTable
        caption="Net worth over time"
        columns={PERCENTILES.map(({ name }) => name)}
        rows={points.map((point) => ({
          point,
          values: PERCENTILES.map(({ key }) => formatWholeDollars(point.band[key])),
        }))}
      />
      <SpareCashLines profile={profile} projection={projection} />
      <div>
        <p id={partsId} className="font-medium">
          What it is made of
        </p>
        <p className="text-sm text-muted-foreground">
          At the end. A range reads pessimistic / median / optimistic.
        </p>
        <ul aria-label="What it is made of at the end" className="mt-1 flex flex-col gap-1">
          <Part name="Accounts" value={bandText(last.accounts)} />
          <Part name="Assets" value={formatWholeDollars(last.assets)} />
          <Part name="Debts" value={formatWholeDollars(last.debts)} />
          {last.uncoveredShortfall.p90 > 0 ? (
            <Part name="Uncovered shortfall" value={bandText(last.uncoveredShortfall)} />
          ) : null}
        </ul>
      </div>
    </section>
  );
}

function Part({ name, value }: { name: string; value: string }) {
  return (
    <li className="flex flex-wrap justify-between gap-x-3">
      <span>{name}</span>
      <span className="ml-auto text-right wrap-anywhere tabular-nums">{value}</span>
    </li>
  );
}

/** What happens to SpareCash, or where a Shortfall comes from (AC-24). */
function SpareCashLines({
  profile,
  projection,
}: {
  profile: FinancialProfile;
  projection: Projection;
}) {
  const lines = spareCashText(profile, projection);
  return lines.length > 0 ? (
    <div className="rounded-lg border border-border p-3">
      {lines.map((line) => (
        <p key={line} className="mb-2 wrap-anywhere last-of-type:mb-0">
          {line}
        </p>
      ))}
      <Link to="/numbers" className={LINK_CLASS}>
        Your numbers
      </Link>
    </div>
  ) : null;
}
