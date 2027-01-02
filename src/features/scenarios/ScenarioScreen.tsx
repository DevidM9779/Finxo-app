import { useEffect, useId, useMemo, useRef } from 'react';
import { Link, Navigate } from 'react-router';

import { projectionHorizon } from '@/engine/scenario/projectionHorizon';
import { ItemSheets } from '@/features/items/ItemSheets';
import { useItemsStore } from '@/features/items/itemsStore';
import { StaleBalances } from '@/features/items/StaleBalances';
import { AssumptionsForm } from '@/features/projections/AssumptionsForm';
import { AssumptionsSection } from '@/features/projections/AssumptionsSection';
import { BirthYearForm } from '@/features/projections/BirthYearForm';
import { useProjectionStore } from '@/features/projections/projectionStore';
import { LINK_CLASS } from '@/features/projections/styles';
import { ViewToggle } from '@/features/projections/ViewToggle';
import { AccountsComparison } from '@/features/scenarios/AccountsComparison';
import { ChangeList } from '@/features/scenarios/ChangeList';
import { ChangeSheets } from '@/features/scenarios/ChangeSheets';
import { monthlyEffectText, shortfallText } from '@/features/scenarios/comparisonText';
import { contributionScreenProblems } from '@/features/scenarios/contributionProblem';
import { DebtsComparison } from '@/features/scenarios/DebtsComparison';
import { EquityComparison } from '@/features/scenarios/EquityComparison';
import { NetWorthComparison } from '@/features/scenarios/NetWorthComparison';
import { useScenarioStore } from '@/features/scenarios/scenarioStore';
import { useComparison } from '@/features/scenarios/useComparison';
import { useSavedMessage } from '@/lib/useSavedMessage';
import { useStoredProfile } from '@/lib/useStoredProfile';
import type { FinancialProfile } from '@/schemas/profile';
import type { ProjectionInput } from '@/schemas/projection';
import { Button } from '@/ui/button';
import { SavedMessage } from '@/ui/saved-message';
import { UnreadableProfile } from '@/ui/unreadable-profile';

/** The seed of the Projection screen, so that both show the same Baseline. */
const SEED = 1;

const count = new Intl.NumberFormat('en-US');

/** "Try changes": the Scenario's Changes and its Comparison with the Baseline (spec 008). */
export function ScenarioScreen() {
  const stored = useStoredProfile();
  switch (stored.status) {
    case 'loading':
      return <p className="text-muted-foreground">Loading…</p>;
    case 'missing':
      return <Navigate to="/start" replace />;
    case 'invalid':
      return <UnreadableProfile />;
    case 'ready':
      return <Changes profile={stored.profile} />;
  }
}

function Changes({ profile }: { profile: FinancialProfile }) {
  const { startMonth, birthYear, assumptions } = profile;
  const horizon =
    birthYear === undefined
      ? undefined
      : projectionHorizon(startMonth, birthYear, assumptions.targetAge);
  const problems = contributionScreenProblems(profile);
  const hasChanges = (profile.scenarios[0]?.changes.length ?? 0) > 0;

  const headingRef = useRef<HTMLHeadingElement>(null);
  const itemSheet = useItemsStore((state) => state.sheet);
  const openItemSheet = useItemsStore((state) => state.open);
  const changeForm = useScenarioStore((state) => state.form);
  const assumptionsOpen = useProjectionStore((state) => state.assumptionsOpen);
  const openAssumptions = useProjectionStore((state) => state.openAssumptions);
  const closeAssumptions = useProjectionStore((state) => state.closeAssumptions);
  // The store outlives the screen, so leaving the screen has to close the sheet.
  useEffect(() => closeAssumptions, [closeAssumptions]);
  const savedMessage = useSavedMessage({
    headingRef,
    sheetIsOpen: assumptionsOpen || itemSheet !== null || changeForm !== null,
    content: profile,
  });

  let comparison = null;
  if (problems.length > 0) {
    comparison = (
      <div role="alert" className="flex flex-col gap-2">
        {problems.map((problem) => (
          <p key={problem} className="wrap-anywhere">
            {problem}
          </p>
        ))}
      </div>
    );
  } else if (!hasChanges) {
    // The list of Changes already says that there are none.
  } else if (horizon === undefined) {
    comparison = <BirthYearForm profile={profile} />;
  } else if (horizon === null) {
    comparison = (
      <div className="flex flex-col items-start gap-3">
        <p>
          You&apos;ve reached your target age of {assumptions.targetAge}. Choose a later one to see
          a projection.
        </p>
        <Button onClick={openAssumptions}>Choose a target age</Button>
      </div>
    );
  } else {
    comparison = <Compared profile={profile} horizonPeriods={horizon} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold outline-none">
          Try changes
        </h2>
        <nav className="flex flex-wrap gap-x-6">
          <Link to="/" className={LINK_CLASS}>
            See your month
          </Link>
          <Link to="/numbers" className={LINK_CLASS}>
            Your numbers
          </Link>
          <Link to="/projection" className={LINK_CLASS}>
            See your future
          </Link>
        </nav>
        <p className="text-sm text-muted-foreground">
          See how changes could play out, compared with changing nothing. Your numbers stay as they
          are.
        </p>
      </div>
      <StaleBalances
        startMonth={startMonth}
        onUpdate={() => {
          savedMessage.hide();
          openItemSheet({ kind: 'balances' });
        }}
      />
      <ChangeList profile={profile} horizonPeriods={horizon ?? undefined} />
      {comparison}
      <ChangeSheets profile={profile} onSaved={savedMessage.show} />
      {assumptionsOpen && birthYear !== undefined ? (
        <AssumptionsForm
          profile={profile}
          onClose={closeAssumptions}
          onSaved={() => {
            closeAssumptions();
            savedMessage.show();
          }}
        />
      ) : null}
      <ItemSheets profile={profile} onSaved={savedMessage.show} />
      <SavedMessage isShown={savedMessage.isShown} />
    </div>
  );
}

function Compared({
  profile,
  horizonPeriods,
}: {
  profile: FinancialProfile;
  horizonPeriods: number;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h3 id={headingId} className="text-lg font-semibold">
          Compared with changing nothing
        </h3>
        <p className="text-sm text-muted-foreground">
          An estimate, not a promise. Both sides use the same{' '}
          {count.format(profile.assumptions.runs)} simulated markets built from US history since
          1928. Past returns don&apos;t predict future ones, and US markets did better than most.
        </p>
      </div>
      <Results profile={profile} horizonPeriods={horizonPeriods} />
    </section>
  );
}

function Results({
  profile,
  horizonPeriods,
}: {
  profile: FinancialProfile;
  horizonPeriods: number;
}) {
  const view = useProjectionStore((state) => state.view);
  // The same object while nothing changed, so that nothing runs again.
  const input = useMemo<ProjectionInput>(
    () => ({ profile, horizonPeriods, seed: SEED }),
    [profile, horizonPeriods],
  );
  const { status, shown, retry } = useComparison(input);

  if (status === 'too-large') {
    return (
      <div role="alert" className="flex flex-col items-start">
        <p>That amount is too large to estimate.</p>
        <Link to="/numbers" className={LINK_CLASS}>
          Your numbers
        </Link>
      </div>
    );
  }
  if (status === 'failed') {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>Could not estimate. Please try again.</p>
        <Button onClick={retry}>Try again</Button>
      </div>
    );
  }
  if (!shown) {
    return (
      <p role="status" className="text-muted-foreground">
        Estimating…
      </p>
    );
  }
  // Names, amounts and dates all come from the profile that was compared (EC-20).
  const props = { comparison: shown.comparison, profile: shown.profile, view };
  const { monthlyEffect } = shown.comparison;
  const lines = [
    ...(monthlyEffect ? monthlyEffectText(monthlyEffect, shown.profile.startMonth) : []),
    ...shortfallText(shown.comparison, shown.profile),
  ];
  return (
    <>
      <p role="status" className="text-muted-foreground empty:hidden">
        {status === 'updating' ? 'Updating…' : ''}
      </p>
      <ViewToggle />
      {lines.length > 0 ? (
        <div className="flex flex-col gap-2">
          {lines.map((line) => (
            <p key={line} className="wrap-anywhere">
              {line}
            </p>
          ))}
        </div>
      ) : null}
      <NetWorthComparison {...props} />
      <DebtsComparison {...props} />
      <EquityComparison {...props} />
      <AccountsComparison {...props} />
      <AssumptionsSection
        profile={shown.profile}
        horizonPeriods={shown.comparison.scenario.rows.nominal.length}
        extraLines={[
          'Extra payments keep their dollar amount. New expense and contribution amounts rise like the ones they replace.',
        ]}
      />
    </>
  );
}
