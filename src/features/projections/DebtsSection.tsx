import { useId } from 'react';
import { Link } from 'react-router';

import type { DollarView } from '@/features/projections/chartPoints';
import { allDebtsPaidText, endText, payoffText } from '@/features/projections/projectionText';
import { LINK_CLASS } from '@/features/projections/styles';
import { formatWholeDollars } from '@/lib/format';
import type { FinancialProfile } from '@/schemas/profile';
import type { Projection } from '@/schemas/projection';

/** When each Debt is paid off, and the interest it costs (AC-20). */
export function DebtsSection({
  projection,
  profile,
  view,
}: {
  projection: Projection;
  profile: FinancialProfile;
  view: DollarView;
}) {
  const headingId = useId();
  const rows = projection.rows[view];
  const last = rows.at(-1);
  if (projection.debts.length === 0 || !last) {
    return null;
  }
  const { startMonth, assumptions } = profile;
  const span = { startMonth, horizonPeriods: rows.length, targetAge: assumptions.targetAge };
  const allPaid = allDebtsPaidText(projection.debts, startMonth);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="text-lg font-semibold">
        Debts
      </h3>
      <ul className="flex flex-col gap-3">
        {projection.debts.map((debt) => (
          <li key={debt.debtId}>
            <p className="font-medium wrap-anywhere">
              {profile.debts.find(({ id }) => id === debt.debtId)?.name}
            </p>
            {payoffText(debt, view, span).map((line) => (
              <p key={line}>{line}</p>
            ))}
            <Link to={`/debt/${debt.debtId}`} className={LINK_CLASS}>
              What this debt costs
            </Link>
          </li>
        ))}
      </ul>
      {allPaid ? <p className="font-medium">{allPaid}</p> : null}
      <p>
        {`Estimated interest paid by ${endText(startMonth, rows.length)}: ${formatWholeDollars(last.cumulativeInterest)}`}
      </p>
      {view === 'todaysDollars' ? (
        <p className="text-sm text-muted-foreground">
          Loan papers show interest in nominal dollars. Switch to Nominal to compare.
        </p>
      ) : null}
    </section>
  );
}
