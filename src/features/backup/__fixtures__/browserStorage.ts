import { vi } from 'vitest';

/**
 * Gives jsdom a `navigator.storage`, which it lacks. It remembers a granted request, as browsers do.
 * Call `removeBrowserStorage()` afterwards.
 */
export function stubBrowserStorage({
  persisted = false,
  granted = false,
}: { persisted?: boolean; granted?: boolean } = {}) {
  let isPersisted = persisted;
  const storage = {
    persisted: vi.fn(() => Promise.resolve(isPersisted)),
    persist: vi.fn(() => {
      isPersisted = isPersisted || granted;
      return Promise.resolve(isPersisted);
    }),
  };
  Object.defineProperty(navigator, 'storage', { value: storage, configurable: true });
  return storage;
}

export function removeBrowserStorage(): void {
  Reflect.deleteProperty(navigator, 'storage');
}
