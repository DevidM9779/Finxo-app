import { centsToDollarString, type Cents } from '@/engine/money';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** Formats Cents as US dollars, e.g. `$3,499.50` or `-$12.00`. Exact: no floating-point dollars. */
export function formatCents(amount: Cents): string {
  return usd.format(centsToDollarString(amount) as Intl.StringNumericLiteral);
}

const wholeUsd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
  signDisplay: 'negative',
});

/** For projected amounts, where cents would suggest a precision that isn't there. */
export function formatWholeDollars(amount: Cents): string {
  return wholeUsd.format(centsToDollarString(amount) as Intl.StringNumericLiteral);
}

const signedWholeUsd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
  signDisplay: 'exceptZero',
});

/** A difference between two projected amounts: "+$149,146", "-$5,000" or "$0". */
export function formatSignedWholeDollars(amount: Cents): string {
  return signedWholeUsd.format(centsToDollarString(amount) as Intl.StringNumericLiteral);
}

const compactUsd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
  signDisplay: 'negative',
});

/** Short amounts such as `$2M`, for chart axes only. */
export function formatCompactDollars(amount: Cents): string {
  return compactUsd.format(centsToDollarString(amount) as Intl.StringNumericLiteral);
}

/** An ISO time in words, by default in the user's time zone: "December 24, 2026 at 6:30 PM". */
export function formatDateTime(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(iso));
}
