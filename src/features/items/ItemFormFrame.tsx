import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

import { RemoveItem, type Removal } from '@/features/items/RemoveItem';
import { StaleBalancesNote } from '@/features/items/StaleBalances';
import { Button } from '@/ui/button';
import { Sheet } from '@/ui/sheet';

/**
 * What every item form shares: the sheet, the reason why a Save was refused, the Save and Remove
 * buttons, and the question before unsaved changes are dropped (EC-14).
 */
export function ItemFormFrame({
  title,
  saveLabel = 'Save',
  problem,
  isDirty,
  isSubmitting,
  onSubmit,
  onClose,
  removal,
  onRemoveNow,
  balancesFrom,
  children,
}: {
  title: string;
  saveLabel?: string;
  problem: string | null;
  isDirty: boolean;
  isSubmitting: boolean;
  onSubmit: () => void;
  onClose: () => void;
  /** Missing when there is nothing to remove, or when it can't be removed (AC-15). */
  removal?: Removal | undefined;
  /** Removes at once, without a question: a Change (spec 008, AC-15). */
  onRemoveNow?: (() => void) | undefined;
  /** The Start month, in a form with a balance. It says so when that month is over (AC-23). */
  balancesFrom?: string | undefined;
  children: ReactNode;
}) {
  const [isRemoving, setIsRemoving] = useState(false);
  // What can be removed can change while the question is open: in another tab, the other Earner can
  // go, and this one is then the last. The form comes back instead of an empty sheet.
  const asking = isRemoving ? removal : undefined;
  const removeButton = useRef<HTMLButtonElement>(null);
  const keep = () => {
    // The form has to be visible again before its button can take the focus back.
    flushSync(() => {
      setIsRemoving(false);
    });
    removeButton.current?.focus();
  };

  return (
    <Sheet
      title={asking ? `Remove ${asking.item.name}?` : title}
      onClose={onClose}
      confirmClose={isDirty}
    >
      {/* The form stays behind the question, so "Keep" goes back to exactly what was typed. */}
      <form
        noValidate
        hidden={asking !== undefined}
        aria-label={title}
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        {balancesFrom === undefined ? null : <StaleBalancesNote startMonth={balancesFrom} />}
        {children}
        {problem ? (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        ) : null}
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {saveLabel}
        </Button>
        {onRemoveNow ? (
          <Button variant="secondary" className="w-full" onClick={onRemoveNow}>
            Remove
          </Button>
        ) : null}
        {removal ? (
          <Button
            ref={removeButton}
            variant="secondary"
            className="w-full"
            onClick={() => {
              setIsRemoving(true);
            }}
          >
            Remove
          </Button>
        ) : null}
      </form>
      {asking ? <RemoveItem {...asking} onKeep={keep} /> : null}
    </Sheet>
  );
}
