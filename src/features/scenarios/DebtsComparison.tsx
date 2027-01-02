import { useId } from 'react';
import { Link } from 'react-router';

import type { DollarView } from '@/features/projections/chartPoints';
import { allDebtsPaidText, endText, payoffText } from '@/features/projections/projectionText';
import { LINK_CLASS } from '@/features/projections/styles';
import { debtDifferenceText } from '@/features/scenarios/comparisonText';
import { SideLines } from '@/features/scenarios/SideLines';
import { formatWholeDollars } from '@/lib/format';
import type { Comparison } from '@/schemas/comparison';
import type { FinancialProfile } from '@/schemas/profile';

/** Each Debt's payoff and interest without and with the Changes (AC-18). */
export function DebtsComparison({
  comparison: { baseline, scenario },
  profile,
  view,
}: {
  comparison: Comparison;
  profile: FinancialProfile;
  view: DollarView;
}) {
  const headingId = useId();
  const before = baseline.rows[view].at(-1);
  const after = scenario.rows[view].at(-1);
  if (scenario.debts.length === 0 || !before || !after) {
    return null;
  }
  const { startMonth, assumptions } = profile;
  const horizonPeriods = scenario.rows[view].length;
  const span = { startMonth, horizonPeriods, targetAge: assumptions.targetAge };
  const interestBy = (amount: typeof before.cumulativeInterest) =>
    `Estimated interest paid by ${endText(startMonth, horizonPeriods)}: ${formatWholeDollars(amount)}`;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h4 id={headingId} className="text-lg font-semibold">
        Debts
      </h4>
      <ul aria-labelledby={headingId} className="flex flex-col gap-3">
        {scenario.debts.map((debt) => {
          const unchanged = baseline.debts.find(({ debtId }) => debtId === debt.debtId);
          return unchanged ? (
            <li key={debt.debtId}>
              <p>
                <Link to={`/debt/${debt.debtId}`} className={`${LINK_CLASS} wrap-anywhere`}>
                  {profile.debts.find(({ id }) => id === debt.debtId)?.name}
                </Link>
              </p>
              <SideLines
                before={payoffText(unchanged, view, span).join('. ')}
                after={payoffText(debt, view, span).join('. ')}
              />
              {debtDifferenceText(unchanged, debt, view).map((line) => (
                <p key={line} className="font-medium">
                  {line}
                </p>
              ))}
            </li>
          ) : null;
        })}
      </ul>
      <div>
        <SideLines
          before={allDebtsPaidText(baseline.debts, startMonth)}
          after={allDebtsPaidText(scenario.debts, startMonth)}
        />
      </div>
      <div>
        <SideLines
          before={interestBy(before.cumulativeInterest)}
          after={interestBy(after.cumulativeInterest)}
        />
      </div>
      {view === 'todaysDollars' ? (
        <p className="text-sm text-muted-foreground">
          Loan papers show interest in nominal dollars. Switch to Nominal to compare.
        </p>
      ) : null}
    </section>
  );
}
