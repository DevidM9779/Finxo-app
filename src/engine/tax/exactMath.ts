/**
 * Exact integer arithmetic for the tax estimate's cent·bps intermediates (spec 001, plan.md
 * "Precision strategy"). Not money primitives: these are plain integer helpers that refuse to
 * lose precision. A result outside the safe-integer range throws a `RangeError` (EC-10).
 */

function assertSafe(value: number, operation: string): number {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`Tax estimate ${operation} left the safe-integer range: ${String(value)}`);
  }
  return value;
}

/** `a × b` for safe integers. Throws a `RangeError` if the product is not a safe integer. */
export function mulExact(a: number, b: number): number {
  return assertSafe(a * b, 'multiplication');
}

/** `a + b` for safe integers. Throws a `RangeError` if the sum is not a safe integer. */
export function addExact(a: number, b: number): number {
  return assertSafe(a + b, 'addition');
}
