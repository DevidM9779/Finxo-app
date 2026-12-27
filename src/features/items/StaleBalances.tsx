import { monthsBetween } from '@/engine/startMonth/monthsBetween';
import { useItemsStore } from '@/features/items/itemsStore';
import { formatMonth } from '@/lib/startMonth';
import { useCurrentMonth } from '@/lib/useCurrentMonth';
import { StartMonthSchema } from '@/schemas/period';
import { Button } from '@/ui/button';
import { useLeaveSheet } from '@/ui/leaveSheet';

/**
 * True when a later month than the Start month has begun. The current month must also be one that
 * can be stored, so nothing is offered after 2099 (EC-23).
 */
function useAreBalancesOld(startMonth: string): boolean {
  const month = useCurrentMonth();
  return monthsBetween(startMonth, month) > 0 && StartMonthSchema.safeParse(month).success;
}

/** On a screen: says that the balances are from an earlier month, and offers to update them. */
export function StaleBalances({
  startMonth,
  onUpdate,
}: {
  startMonth: string;
  onUpdate: () => void;
}) {
  return useAreBalancesOld(startMonth) ? (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border p-3">
      <p>Your balances are from {formatMonth(startMonth)}.</p>
      <Button variant="secondary" onClick={onUpdate}>
        Update balances
      </Button>
    </div>
  ) : null;
}

/** In a form with a balance: the amount belongs to the Start month, not to today (AC-23). */
export function StaleBalancesNote({ startMonth }: { startMonth: string }) {
  const open = useItemsStore((state) => state.open);
  const leaveSheet = useLeaveSheet();
  return useAreBalancesOld(startMonth) ? (
    <div className="flex flex-col items-start gap-1 rounded-lg bg-muted p-3 text-sm">
      <p>
        Your balances are from {formatMonth(startMonth)}. To enter today&apos;s, update them all
        first.
      </p>
      <button
        type="button"
        className="min-h-11 rounded-md font-medium underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        onClick={() => {
          leaveSheet(() => {
            open({ kind: 'balances' });
          });
        }}
      >
        Update balances
      </button>
    </div>
  ) : null;
}
