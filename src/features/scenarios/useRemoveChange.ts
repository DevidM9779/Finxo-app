import { useState } from 'react';

import { removeChange } from '@/db/changeScenario';
import { saveEdit } from '@/lib/saveEdit';

/** Removes one Change at once (AC-15), and says why when it couldn't. */
export function useRemoveChange(changeId: string, onRemoved: () => void) {
  const [problem, setProblem] = useState<string | null>(null);
  const run = async () => {
    const reason = await saveEdit((profile) => removeChange(profile, changeId));
    setProblem(reason);
    if (reason === null) {
      onRemoved();
    }
  };
  return { problem, remove: () => void run() };
}
