import { useId } from 'react';

import type { ItemList } from '@/db/putInProfile';
import { ADD_LABELS, hasRoom, limitLine, LIST_NAMES } from '@/features/items/itemLists';
import { itemRows } from '@/features/items/itemRows';
import type { OpenSheet } from '@/features/items/itemsStore';
import type { FinancialProfile } from '@/schemas/profile';
import { Button } from '@/ui/button';

/** One section of "Your numbers": the items of one or two lists, and a button to add to each. */
export function ItemSection({
  heading,
  lists,
  profile,
  onOpen,
}: {
  heading: string;
  lists: readonly ItemList[];
  profile: FinancialProfile;
  onOpen: (sheet: OpenSheet) => void;
}) {
  const headingId = useId();
  const rows = lists.flatMap((list) => itemRows(profile, list).map((row) => ({ list, row })));
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="text-sm font-medium text-muted-foreground">
        {heading}
      </h3>
      {rows.length > 0 ? (
        <ul className="divide-y divide-border">
          {rows.map(({ list, row }) => (
            <li key={row.id}>
              <button
                type="button"
                className="flex min-h-11 w-full items-start justify-between gap-4 rounded-md py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onClick={() => {
                  onOpen({ kind: 'edit', list, id: row.id });
                }}
              >
                {/* The spaces keep the lines apart in the button's name. */}
                <span className="flex min-w-0 flex-col wrap-anywhere">
                  <span>{row.name}</span>{' '}
                  {row.detail === null ? null : (
                    <span className="text-sm text-muted-foreground">{row.detail}</span>
                  )}
                </span>{' '}
                <span className="flex shrink-0 flex-col items-end tabular-nums">
                  <span>{row.amount}</span>{' '}
                  {row.isMonthly ? (
                    <span className="text-sm text-muted-foreground">a month</span>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>No {lists.map((list) => LIST_NAMES[list]).join(' or ')} yet.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {lists
          .filter((list) => hasRoom(profile, list))
          .map((list) => (
            <Button
              key={list}
              variant="secondary"
              onClick={() => {
                onOpen({ kind: 'add', list });
              }}
            >
              {ADD_LABELS[list]}
            </Button>
          ))}
      </div>
      {lists.map((list) => {
        const limit = limitLine(profile, list);
        return limit === null ? null : (
          <p key={list} className="text-sm text-muted-foreground">
            {limit}
          </p>
        );
      })}
    </section>
  );
}
