import { useId } from 'react';

import { spareCashAccount } from '@/engine/scenario/spareCashAccount';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { useProjectionStore } from '@/features/projections/projectionStore';
import { assumptionSpareCashText, horizonText } from '@/features/projections/projectionText';
import { LINK_CLASS } from '@/features/projections/styles';
import { SIMULATED_POT_NAME } from '@/lib/itemNames';
import { bpsToPercentString } from '@/lib/percent';
import type { FinancialProfile } from '@/schemas/profile';

const count = new Intl.NumberFormat('en-US');

/** Every Assumption behind the Projection, and "Change" (AC-25). */
export function AssumptionsSection({
  profile,
  horizonPeriods,
  extraLines = [],
}: {
  profile: FinancialProfile;
  horizonPeriods: number;
  /** Assumptions that only the calling screen has. */
  extraLines?: readonly string[];
}) {
  const headingId = useId();
  const open = useProjectionStore((state) => state.openAssumptions);
  const { startMonth, birthYear = 0, assumptions } = profile;
  const { targetAge, inflationBps, contributionGrowthBps, runs, blockYears } = assumptions;
  const inflation = bpsToPercentString(inflationBps);
  const account = spareCashAccount(profile)?.name ?? SIMULATED_POT_NAME;
  const lines = [
    horizonText(startMonth, horizonPeriods, birthYear, targetAge).assumption,
    `Prices rise ${inflation}% a year`,
    contributionGrowthBps === undefined
      ? `Pay and contributions rise ${inflation}% a year, the same as inflation`
      : `Pay and contributions rise ${bpsToPercentString(contributionGrowthBps)}% a year`,
    `Taxes stay the same share of pay as today (${String(taxYear2026.taxYear)} rules). If pay grows faster than inflation, real taxes could be higher.`,
    "Expenses and other income rise with inflation. Debt payments don't.",
    assumptionSpareCashText(account),
    "Homes, cars and other assets keep today's value after inflation. Real values can rise, and cars usually lose value.",
    'Social Security is left out. Any benefit would come on top of this estimate.',
    'Fund fees, taxes on growth and withdrawals, and yearly IRS limits are left out.',
    `${count.format(runs)} simulated markets, built from blocks of ${String(blockYears)} ${blockYears === 1 ? 'year' : 'years'} in a row`,
    ...extraLines,
  ];
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 id={headingId} className="text-lg font-semibold">
          Assumptions
        </h3>
        <button type="button" className={LINK_CLASS} onClick={open}>
          Change
        </button>
      </div>
      <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
        {lines.map((line) => (
          <li key={line} className="wrap-anywhere">
            {line}
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        Returns: Aswath Damodaran, NYU Stern. Prices: U.S. Bureau of Labor Statistics, CPI-U.
      </p>
    </section>
  );
}
