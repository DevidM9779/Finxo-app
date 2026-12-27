import { useId } from 'react';

import type { DollarView } from '@/features/projections/chartPoints';
import { endText } from '@/features/projections/projectionText';
import { formatWholeDollars } from '@/lib/format';
import { SIMULATED_POT_NAME } from '@/lib/itemNames';
import type { FinancialProfile } from '@/schemas/profile';
import type { Projection } from '@/schemas/projection';

/** The Band of each Account at the end of the Horizon (AC-21). */
export function AccountsSection({
  projection,
  profile,
  view,
}: {
  projection: Projection;
  profile: FinancialProfile;
  view: DollarView;
}) {
  const headingId = useId();
  if (projection.accounts.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="text-lg font-semibold">
        Accounts
      </h3>
      <p className="text-sm text-muted-foreground">
        By {endText(profile.startMonth, projection.rows[view].length)}: pessimistic / median /
        optimistic.
      </p>
      <ul className="flex flex-col gap-2">
        {projection.accounts.map(({ accountId, series }) => {
          const band = series[view].at(-1)?.balance;
          return (
            <li key={accountId ?? 'pot'} className="flex flex-wrap justify-between gap-x-3">
              <span className="wrap-anywhere">
                {profile.accounts.find(({ id }) => id === accountId)?.name ?? SIMULATED_POT_NAME}
              </span>
              <span className="ml-auto text-right wrap-anywhere tabular-nums">
                {band ? [band.p10, band.p50, band.p90].map(formatWholeDollars).join(' / ') : null}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
