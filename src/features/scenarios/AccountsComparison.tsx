import { useId } from 'react';

import { cents } from '@/engine/money';
import type { DollarView } from '@/features/projections/chartPoints';
import { endText } from '@/features/projections/projectionText';
import { SideLines } from '@/features/scenarios/SideLines';
import { formatWholeDollars } from '@/lib/format';
import { SIMULATED_POT_NAME } from '@/lib/itemNames';
import type { Comparison } from '@/schemas/comparison';
import type { FinancialProfile } from '@/schemas/profile';
import type { Projection } from '@/schemas/projection';

/** The Band at the end of one Account, written out. A simulated pot that a side lacks holds $0. */
function bandAtEnd({ accounts }: Projection, accountId: string | null, view: DollarView) {
  const band = accounts.find((account) => account.accountId === accountId)?.series[view].at(-1)
    ?.balance ?? { p10: cents(0), p50: cents(0), p90: cents(0) };
  return [band.p10, band.p50, band.p90].map(formatWholeDollars).join(' / ');
}

/** The Accounts whose Band at the end differs with the Changes (AC-19). */
export function AccountsComparison({
  comparison: { baseline, scenario },
  profile,
  view,
}: {
  comparison: Comparison;
  profile: FinancialProfile;
  view: DollarView;
}) {
  const headingId = useId();
  const ids = new Set(
    [...scenario.accounts, ...baseline.accounts].map(({ accountId }) => accountId),
  );
  const changed = [...ids]
    .map((accountId) => ({
      accountId,
      before: bandAtEnd(baseline, accountId, view),
      after: bandAtEnd(scenario, accountId, view),
    }))
    .filter(({ before, after }) => before !== after);
  if (changed.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h4 id={headingId} className="text-lg font-semibold">
        Accounts
      </h4>
      <p className="text-sm text-muted-foreground">
        By {endText(profile.startMonth, scenario.rows[view].length)}: pessimistic / median /
        optimistic.
      </p>
      <ul aria-labelledby={headingId} className="flex flex-col gap-3">
        {changed.map(({ accountId, before, after }) => (
          <li key={accountId ?? 'pot'}>
            <p className="font-medium wrap-anywhere">
              {profile.accounts.find(({ id }) => id === accountId)?.name ?? SIMULATED_POT_NAME}
            </p>
            <SideLines before={before} after={after} />
          </li>
        ))}
      </ul>
    </section>
  );
}
