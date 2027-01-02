import { useEffect, useMemo, useRef } from 'react';
import { Link, Navigate } from 'react-router';

import { projectionHorizon } from '@/engine/scenario/projectionHorizon';
import { ItemSheets } from '@/features/items/ItemSheets';
import { useItemsStore } from '@/features/items/itemsStore';
import { StaleBalances } from '@/features/items/StaleBalances';
import { AccountsSection } from '@/features/projections/AccountsSection';
import { AssumptionsForm } from '@/features/projections/AssumptionsForm';
import { AssumptionsSection } from '@/features/projections/AssumptionsSection';
import { BirthYearForm } from '@/features/projections/BirthYearForm';
import { DebtsSection } from '@/features/projections/DebtsSection';
import { EquitySection } from '@/features/projections/EquitySection';
import { NetWorthSection } from '@/features/projections/NetWorthSection';
import { useProjectionStore } from '@/features/projections/projectionStore';
import { LINK_CLASS } from '@/features/projections/styles';
import { useProjection } from '@/features/projections/useProjection';
import { ViewToggle } from '@/features/projections/ViewToggle';
import { useSavedMessage } from '@/lib/useSavedMessage';
import { useStoredProfile } from '@/lib/useStoredProfile';
import type { FinancialProfile } from '@/schemas/profile';
import type { ProjectionInput } from '@/schemas/projection';
import { Button } from '@/ui/button';
import { SavedMessage } from '@/ui/saved-message';
import { UnreadableProfile } from '@/ui/unreadable-profile';

/** One seed for everyone, so that a profile always gives the same picture. */
const SEED = 1;

const count = new Intl.NumberFormat('en-US');

/** "Your future if nothing changes": the Baseline Projection (spec 007). */
export function ProjectionScreen() {
  const stored = useStoredProfile();
  switch (stored.status) {
    case 'loading':
      return <p className="text-muted-foreground">Loading…</p>;
    case 'missing':
      return <Navigate to="/start" replace />;
    case 'invalid':
      return <UnreadableProfile />;
    case 'ready':
      return <Future profile={stored.profile} />;
  }
}

function Future({ profile }: { profile: FinancialProfile }) {
  const { startMonth, birthYear, assumptions } = profile;
  const horizon =
    birthYear === undefined
      ? undefined
      : projectionHorizon(startMonth, birthYear, assumptions.targetAge);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const itemSheet = useItemsStore((state) => state.sheet);
  const openItemSheet = useItemsStore((state) => state.open);
  const assumptionsOpen = useProjectionStore((state) => state.assumptionsOpen);
  const openAssumptions = useProjectionStore((state) => state.openAssumptions);
  const closeAssumptions = useProjectionStore((state) => state.closeAssumptions);
  // The store outlives the screen, so leaving the screen has to close the sheet.
  useEffect(() => closeAssumptions, [closeAssumptions]);
  const savedMessage = useSavedMessage({
    headingRef,
    sheetIsOpen: assumptionsOpen || itemSheet !== null,
    content: profile,
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold outline-none">
          Your future if nothing changes
        </h2>
        <nav className="flex flex-wrap gap-x-6">
          <Link to="/" className={LINK_CLASS}>
            See your month
          </Link>
          <Link to="/numbers" className={LINK_CLASS}>
            Your numbers
          </Link>
          <Link to="/scenario" className={LINK_CLASS}>
            Try changes
          </Link>
        </nav>
        <p className="text-sm text-muted-foreground">
          An estimate, not a promise. It is based on {count.format(assumptions.runs)} simulated
          markets built from US history since 1928. Past returns don&apos;t predict future ones, and
          US markets did better than most.
        </p>
      </div>
      <StaleBalances
        startMonth={startMonth}
        onUpdate={() => {
          savedMessage.hide();
          openItemSheet({ kind: 'balances' });
        }}
      />
      {horizon === undefined ? (
        <BirthYearForm profile={profile} />
      ) : horizon === null ? (
        <div className="flex flex-col items-start gap-3">
          <p>
            You&apos;ve reached your target age of {assumptions.targetAge}. Choose a later one to
            see a projection.
          </p>
          <Button onClick={openAssumptions}>Choose a target age</Button>
        </div>
      ) : (
        <Estimate profile={profile} horizonPeriods={horizon} />
      )}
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

function Estimate({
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
  const { status, shown, retry } = useProjection(input);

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
  // Names, amounts and dates all come from the profile that was estimated (EC-15).
  const props = { projection: shown.projection, profile: shown.profile, view };
  return (
    <>
      <p role="status" className="text-muted-foreground empty:hidden">
        {status === 'updating' ? 'Updating…' : ''}
      </p>
      <ViewToggle />
      <NetWorthSection {...props} />
      <DebtsSection {...props} />
      <EquitySection {...props} />
      <AccountsSection {...props} />
      <AssumptionsSection
        profile={shown.profile}
        horizonPeriods={shown.projection.rows.nominal.length}
      />
    </>
  );
}
