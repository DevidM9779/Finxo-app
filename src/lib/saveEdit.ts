import { z } from 'zod';

import { profileRepository } from '@/db/profileRepository';
import { buildFlowGraph } from '@/engine/cashflow/buildFlowGraph';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

/**
 * Applies an edit to the stored FinancialProfile. Returns `null` once it is saved, or the reason
 * why nothing was: a schema's own message, or an amount the engine can't estimate (EC-8).
 * `edit` gets the profile as it is stored now, not as it was when the sheet opened.
 */
export async function saveEdit(
  edit: (profile: FinancialProfile) => FinancialProfile,
): Promise<string | null> {
  try {
    await profileRepository.update((current) => {
      if (!current) {
        throw new Error('There is no profile to edit.');
      }
      const edited = FinancialProfileSchema.parse(edit(current));
      // Throws a RangeError when the Sankey couldn't show this profile. Then nothing is saved.
      buildFlowGraph(edited, taxYear2026);
      return edited;
    });
    return null;
  } catch (error) {
    if (error instanceof z.ZodError) {
      return [...new Set(error.issues.map(({ message }) => message))].join(' ');
    }
    if (error instanceof RangeError) {
      return 'That amount is too large to estimate.';
    }
    return 'Could not save. Please try again.';
  }
}
