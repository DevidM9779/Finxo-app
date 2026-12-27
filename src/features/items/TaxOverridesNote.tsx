import type { Assumptions } from '@/schemas/profile';

/**
 * Shown before the number of Earners changes: the user's own tax amounts were entered for the
 * household as it was (EC-16).
 */
export function TaxOverridesNote({ assumptions }: { assumptions: Assumptions }) {
  return Object.keys(assumptions.taxOverrides).length > 0 ? (
    <p className="text-sm">Your own tax amounts stay the same. Check that they still fit.</p>
  ) : null;
}
