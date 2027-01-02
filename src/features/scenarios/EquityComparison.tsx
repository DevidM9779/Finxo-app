import { useId } from 'react';

import type { DollarView } from '@/features/projections/chartPoints';
import { endText } from '@/features/projections/projectionText';
import { SideLines } from '@/features/scenarios/SideLines';
import { formatWholeDollars } from '@/lib/format';
import type { Comparison } from '@/schemas/comparison';
import type { FinancialProfile } from '@/schemas/profile';

/** Equity at the end without and with the Changes, per Asset with a linked Debt (AC-19). */
export function EquityComparison({
  comparison: { baseline, scenario },
  profile,
  view,
}: {
  comparison: Comparison;
  profile: FinancialProfile;
  view: DollarView;
}) {
  const headingId = useId();
  if (scenario.equity.length === 0) {
    return null;
  }
  const atEnd = (amount: (typeof scenario.equity)[number] | undefined) => {
    const last = amount?.series[view].at(-1);
    return last === undefined ? null : formatWholeDollars(last);
  };
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h4 id={headingId} className="text-lg font-semibold">
        Equity
      </h4>
      <p className="text-sm text-muted-foreground">
        By {endText(profile.startMonth, scenario.rows[view].length)}.
      </p>
      <ul aria-labelledby={headingId} className="flex flex-col gap-3">
        {scenario.equity.map((equity) => (
          <li key={equity.assetId}>
            <h5 className="font-medium wrap-anywhere">
              {profile.assets.find(({ id }) => id === equity.assetId)?.name}
            </h5>
            <SideLines
              before={atEnd(baseline.equity.find(({ assetId }) => assetId === equity.assetId))}
              after={atEnd(equity)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
