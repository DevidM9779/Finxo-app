import { cents, type Cents } from '@/engine/money';
import { dollarInput } from '@/lib/dollarInput';

/** What the "Extra a month" field holds: an amount, or why it isn't one (spec 008, EC-11). */
export function extraAmount(text: string): { amount: Cents } | { error: string } {
  if (text.trim() === '') {
    return { amount: cents(0) };
  }
  const parsed = dollarInput.safeParse(text);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '' };
  }
  return parsed.data < 0 ? { error: 'Enter an amount above $0.' } : { amount: parsed.data };
}
