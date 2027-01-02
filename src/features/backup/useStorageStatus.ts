import { useCallback, useEffect, useState } from 'react';

import {
  getStorageStatus,
  requestPersistentStorage,
  type StorageStatus,
} from '@/db/persistentStorage';

/**
 * Whether the browser keeps this site's data (`null` until it has answered). `ask()` asks the browser
 * to, reads the status again, and returns whether it agreed. Neither ever throws.
 */
export function useStorageStatus() {
  const [status, setStatus] = useState<StorageStatus | null>(null);

  useEffect(() => {
    void getStorageStatus().then(setStatus);
  }, []);

  const ask = useCallback(async () => {
    const agreed = await requestPersistentStorage();
    setStatus(await getStorageStatus());
    return agreed;
  }, []);

  return { status, ask };
}
