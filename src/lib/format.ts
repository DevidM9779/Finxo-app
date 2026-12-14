import { centsToDollarString, type Cents } from '@/engine/money';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** Formats Cents as US dollars, e.g. `$3,499.50` or `-$12.00`. Exact: no floating-point dollars. */
export function formatCents(amount: Cents): string {
  return usd.format(centsToDollarString(amount) as Intl.StringNumericLiteral);
}
