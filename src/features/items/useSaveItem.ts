import { useState } from 'react';
import type { FieldValues, UseFormReturn } from 'react-hook-form';

import { saveEdit } from '@/lib/saveEdit';
import type { FinancialProfile } from '@/schemas/profile';

/** What every item form gets, whatever its fields are. */
export interface ItemFormProps<Item> {
  /** The item to edit. Missing when adding one. */
  item?: Item | undefined;
  profile: FinancialProfile;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Saves an item form. `edit` puts the parsed form into the profile as it is stored at that moment,
 * so an edit made to another item in the meantime survives (EC-13).
 */
export function useSaveItem<Values extends FieldValues, Result>(
  { handleSubmit, formState: { isDirty, isSubmitting } }: UseFormReturn<Values, unknown, Result>,
  edit: (profile: FinancialProfile, result: Result) => FinancialProfile,
  onSaved: () => void,
  /** A reason to refuse the edited profile that the schema doesn't know (spec 008, AC-9). */
  check?: (edited: FinancialProfile) => string | null,
) {
  /** Why the last Save was refused, when no single field is to blame. */
  const [problem, setProblem] = useState<string | null>(null);
  const save = async (result: Result) => {
    setProblem(null);
    const reason = await saveEdit((profile) => edit(profile, result), check);
    if (reason === null) {
      onSaved();
    } else {
      setProblem(reason);
    }
  };
  const onSubmit = () => void handleSubmit(save)();
  return { problem, isDirty, isSubmitting, onSubmit };
}
