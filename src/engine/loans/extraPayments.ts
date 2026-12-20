import { addCents, cents, type Cents } from '@/engine/money';
import type { ExtraPayment } from '@/schemas/debt';

/** True when an ExtraPayment adds money in the given Period. */
function isDue(extra: ExtraPayment, period: number): boolean {
  if (extra.kind === 'lump-sum') {
    return extra.atPeriod === period;
  }
  return (
    period >= extra.fromPeriod && (extra.untilPeriod === undefined || period <= extra.untilPeriod)
  );
}

/**
 * The total ExtraPayment due in one Period (AC-11): every `recurring` ExtraPayment whose
 * `fromPeriod`…`untilPeriod` range (inclusive; open-ended without `untilPeriod`) covers the Period,
 * plus every `lump-sum` at that Period. Exact integer sum, no rounding.
 */
export function extraPaymentsDue(period: number, extraPayments: readonly ExtraPayment[]): Cents {
  return extraPayments
    .filter((extra) => isDue(extra, period))
    .reduce((total, extra) => addCents(total, extra.amount), cents(0));
}
