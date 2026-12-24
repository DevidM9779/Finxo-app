/**
 * Money primitives (ADR 0004). This is the only place money types and conversions are defined.
 *
 * - All money is an integer number of cents, typed as the branded `Cents`.
 * - `roundCents()` is the only rounding function: the engine calls it once per money amount per
 *   Period (ADRs 0018 and 0019).
 * - Dollars exist only at the UI boundary, as strings: `parseDollars()` and `centsToDollarString()`
 *   convert exactly, without floating-point dollars.
 *
 * This module imports nothing, so `src/schemas/` can use its type guard without an import cycle.
 */

declare const centsBrand: unique symbol;

/** An integer number of cents within the safe-integer range. Create with `cents()` or `roundCents()`. */
export type Cents = number & { readonly [centsBrand]: true };

/** True when `value` is a safe integer, i.e. a valid `Cents` amount. */
export function isCents(value: unknown): value is Cents {
  return Number.isSafeInteger(value);
}

/** Brands an integer as `Cents`. Throws a `RangeError` if it is not a safe integer. */
export function cents(value: number): Cents {
  if (!isCents(value)) {
    throw new RangeError(`Expected a safe integer number of cents, got ${String(value)}`);
  }
  // Normalize -0 so that 0 and -0 never show up as different amounts.
  return (value === 0 ? 0 : value) as Cents;
}

/**
 * Rounds a fractional cent amount to whole cents, half away from zero
 * (0.5 → 1, -0.5 → -1, 2.4999 → 2). Call it once per money amount per simulated Period, nowhere
 * else.
 * Throws a `RangeError` for non-finite input or results outside the safe-integer range.
 */
export function roundCents(value: number): Cents {
  if (!Number.isFinite(value)) {
    throw new RangeError(`Cannot round a non-finite amount: ${String(value)}`);
  }
  return cents(Math.sign(value) * Math.round(Math.abs(value)));
}

/** `a + b`. Throws a `RangeError` if the result leaves the safe-integer range. */
export function addCents(a: Cents, b: Cents): Cents {
  return cents(a + b);
}

/** `a - b`. Throws a `RangeError` if the result leaves the safe-integer range. */
export function subtractCents(a: Cents, b: Cents): Cents {
  return cents(a - b);
}

/**
 * Optional minus, optional `$`, then either comma-grouped thousands (`1,234,567`) or plain digits,
 * then an optional fraction of one or two digits.
 */
const DOLLAR_PATTERN = /^(-)?\$?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/;

/**
 * Parses a user-typed dollar amount into exact `Cents` (UI boundary only).
 * Accepts `1234`, `1234.5`, `1,234.56`, `$1,234.56`, `-12.30` and surrounding whitespace.
 * Returns `null` for anything else, including more than two decimals (`1.005`),
 * bad grouping (`1,23`) and amounts outside the safe-integer range.
 * The cents are built from the string's digits, never by multiplying a float by 100.
 */
export function parseDollars(input: string): Cents | null {
  const match = DOLLAR_PATTERN.exec(input.trim());
  if (!match) {
    return null;
  }
  const [, minus, wholePart = '', fractionPart = ''] = match;
  const digits = wholePart.replaceAll(',', '') + fractionPart.padEnd(2, '0');
  const magnitude = Number(digits);
  if (!Number.isSafeInteger(magnitude)) {
    return null;
  }
  return cents(minus ? -magnitude : magnitude);
}

/**
 * Formats `Cents` as a plain dollar string with exactly two decimals, e.g. `"1234.56"`, `"-0.05"`.
 * Exact (string-based). Use it for input values, or as an `Intl.NumberFormat` string literal.
 */
export function centsToDollarString(amount: Cents): string {
  const sign = amount < 0 ? '-' : '';
  const digits = String(Math.abs(amount)).padStart(3, '0');
  return `${sign}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}
