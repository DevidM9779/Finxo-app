import type { ExtraPayment } from '@/schemas/debt';
import { changeTargetId, type Change } from '@/schemas/scenario';

/** An ExtraPayment, counted from the new Start month, or `null` when it is in the past. */
function moveExtraPayment(extra: ExtraPayment, periods: number): ExtraPayment | null {
  if (extra.kind === 'lump-sum') {
    const atPeriod = extra.atPeriod - periods;
    return atPeriod < 0 ? null : { ...extra, atPeriod };
  }
  const fromPeriod = Math.max(0, extra.fromPeriod - periods);
  if (extra.untilPeriod === undefined) {
    return { ...extra, fromPeriod };
  }
  const untilPeriod = extra.untilPeriod - periods;
  return untilPeriod < 0 ? null : { ...extra, fromPeriod, untilPeriod };
}

/**
 * True when a later Change to the same amount has also started by the new Start month (EC-26).
 * ExtraPayments never replace each other: they add up.
 */
function isReplaced(change: Change, changes: readonly Change[], periods: number): boolean {
  return (
    change.kind !== 'extra-payment' &&
    changes.some(
      (other) =>
        other.kind === change.kind &&
        changeTargetId(other) === changeTargetId(change) &&
        other.fromPeriod > change.fromPeriod &&
        other.fromPeriod <= periods,
    )
  );
}

/**
 * A Scenario's Changes, counted from a Start month that is `periods` (0 or more) later, so that each
 * one keeps its calendar date (spec 006, ADR 0022). One that has started and still applies starts at
 * Period 0. Finished and replaced ones are dropped.
 */
export function moveChanges(changes: readonly Change[], periods: number): Change[] {
  return changes.flatMap((change): Change[] => {
    if (isReplaced(change, changes, periods)) {
      return [];
    }
    if (change.kind === 'extra-payment') {
      const extraPayment = moveExtraPayment(change.extraPayment, periods);
      return extraPayment === null ? [] : [{ ...change, extraPayment }];
    }
    return [{ ...change, fromPeriod: Math.max(0, change.fromPeriod - periods) }];
  });
}
