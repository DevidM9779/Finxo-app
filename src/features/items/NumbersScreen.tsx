import { useRef } from 'react';
import { Link, Navigate } from 'react-router';

import type { ItemList } from '@/db/putInProfile';
import { ItemSection } from '@/features/items/ItemSection';
import { ItemSheets } from '@/features/items/ItemSheets';
import { useItemsStore, type OpenSheet } from '@/features/items/itemsStore';
import { StaleBalances } from '@/features/items/StaleBalances';
import { formatMonth } from '@/lib/startMonth';
import { useSavedMessage } from '@/lib/useSavedMessage';
import { useStoredProfile } from '@/lib/useStoredProfile';
import type { FinancialProfile } from '@/schemas/profile';
import { SavedMessage } from '@/ui/saved-message';
import { UnreadableProfile } from '@/ui/unreadable-profile';

const SECTIONS: readonly { heading: string; lists: readonly ItemList[] }[] = [
  { heading: 'Income', lists: ['earners', 'otherIncomes'] },
  { heading: 'Expenses', lists: ['expenses'] },
  { heading: 'Debts', lists: ['debts'] },
  { heading: 'Accounts', lists: ['accounts'] },
  { heading: 'Assets', lists: ['assets'] },
];

/** "Your numbers": every item of the FinancialProfile, each with its form. */
export function NumbersScreen() {
  const stored = useStoredProfile();
  switch (stored.status) {
    case 'loading':
      return <p className="text-muted-foreground">Loading…</p>;
    case 'missing':
      return <Navigate to="/start" replace />;
    case 'invalid':
      return <UnreadableProfile />;
    case 'ready':
      return <Numbers profile={stored.profile} />;
  }
}

function Numbers({ profile }: { profile: FinancialProfile }) {
  const sheet = useItemsStore((state) => state.sheet);
  const openSheet = useItemsStore((state) => state.open);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const savedMessage = useSavedMessage({
    headingRef,
    sheetIsOpen: sheet !== null,
    content: profile,
  });
  const open = (next: OpenSheet) => {
    savedMessage.hide();
    openSheet(next);
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold outline-none">
            Your numbers
          </h2>
          <nav className="flex flex-wrap gap-x-4">
            <Link
              to="/"
              className="inline-flex min-h-11 items-center rounded-md font-medium underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              See your month
            </Link>
            <Link
              to="/projection"
              className="inline-flex min-h-11 items-center rounded-md font-medium underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              See your future
            </Link>
            <Link
              to="/scenario"
              className="inline-flex min-h-11 items-center rounded-md font-medium underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              Try changes
            </Link>
          </nav>
        </div>
        <p className="text-sm text-muted-foreground">
          Balances from {formatMonth(profile.startMonth)}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          <span>Your numbers are only on this device.</span>
          <Link
            to="/backup"
            className="inline-flex min-h-11 items-center rounded-md font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            Keep a backup
          </Link>
        </p>
      </div>
      <StaleBalances
        startMonth={profile.startMonth}
        onUpdate={() => {
          open({ kind: 'balances' });
        }}
      />
      {SECTIONS.map(({ heading, lists }) => (
        <ItemSection
          key={heading}
          heading={heading}
          lists={lists}
          profile={profile}
          onOpen={open}
        />
      ))}
      <ItemSheets profile={profile} onSaved={savedMessage.show} />
      <SavedMessage isShown={savedMessage.isShown} />
    </div>
  );
}
