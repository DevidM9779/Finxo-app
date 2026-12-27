import { useSyncExternalStore } from 'react';

import { startMonthOf } from '@/lib/startMonth';

/** A tab can stay open for weeks, so the month is read again when the user comes back to it. */
function subscribe(onChange: () => void): () => void {
  document.addEventListener('visibilitychange', onChange);
  return () => {
    document.removeEventListener('visibilitychange', onChange);
  };
}

const currentMonth = () => startMonthOf(new Date());

/** The calendar month on this device, as YYYY-MM. */
export function useCurrentMonth(): string {
  return useSyncExternalStore(subscribe, currentMonth);
}
