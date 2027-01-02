/** The browser's storage API. Older browsers lack it, or some of its methods. */
type BrowserStorage = Partial<Pick<StorageManager, 'persist' | 'persisted'>> | undefined;

/** TypeScript's DOM types say that `navigator.storage` always exists, so this gives its real type. */
const getBrowserStorage = (): BrowserStorage => navigator.storage;

/**
 * Asks the browser not to clear this site's data when the device runs low on space (ADR 0002).
 * Returns whether storage is persistent now, and never throws. Some browsers show a prompt, so call
 * it after the user has saved something, not on page load.
 */
export async function requestPersistentStorage(
  storage: BrowserStorage = getBrowserStorage(),
): Promise<boolean> {
  try {
    if (await storage?.persisted?.()) {
      return true;
    }
    return (await storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

/** Whether the browser keeps this site's data. `unsupported`: it can't be asked. */
export type StorageStatus = 'kept' | 'not-kept' | 'unsupported';

/** Only reads, so it never shows a prompt. Never throws. */
export async function getStorageStatus(
  storage: BrowserStorage = getBrowserStorage(),
): Promise<StorageStatus> {
  try {
    if (!storage?.persisted || !storage.persist) {
      return 'unsupported';
    }
    return (await storage.persisted()) ? 'kept' : 'not-kept';
  } catch {
    return 'unsupported';
  }
}
