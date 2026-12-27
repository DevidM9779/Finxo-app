import { createContext, useContext } from 'react';

/** Provided by `Sheet`: runs `next`, which replaces the sheet, once nothing typed can be lost. */
export const LeaveSheetContext = createContext<(next: () => void) => void>((next) => {
  next();
});

/**
 * For a button inside a sheet that leads somewhere else. If the sheet has unsaved changes, it asks
 * whether to discard them first, as it does for Close.
 */
export const useLeaveSheet = () => useContext(LeaveSheetContext);
