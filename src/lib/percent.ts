/**
 * Percentages at the UI boundary. Rates are stored in basis points (1% = 100 bps, ADR 0004). Both
 * functions work on the digits, like `parseDollars`, so no floating-point math is involved.
 */

/** Digits, then an optional fraction of one or two digits, then an optional `%`. */
const PERCENT_PATTERN = /^(\d+)(?:\.(\d{1,2}))?\s*%?$/;

/**
 * Parses a user-typed percentage into basis points: `5.25` → 525. Returns `null` for anything else,
 * including negative rates and more than two decimals (`5.125`). The caller checks the range.
 */
export function parsePercent(input: string): number | null {
  const match = PERCENT_PATTERN.exec(input.trim());
  if (!match) {
    return null;
  }
  const [, wholePart = '', fractionPart = ''] = match;
  const bps = Number(wholePart + fractionPart.padEnd(2, '0'));
  return Number.isSafeInteger(bps) ? bps : null;
}

/** Writes basis points as a percentage without a `%`, as short as possible: 525 → `5.25`. */
export function bpsToPercentString(bps: number): string {
  const digits = String(bps).padStart(3, '0');
  const fraction = digits.slice(-2).replace(/0+$/, '');
  const whole = digits.slice(0, -2);
  return fraction === '' ? whole : `${whole}.${fraction}`;
}
