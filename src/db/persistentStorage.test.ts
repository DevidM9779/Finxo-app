import { afterEach, describe, expect, it, vi } from 'vitest';

import { requestPersistentStorage } from '@/db/persistentStorage';

/** A browser's storage API with fixed answers. */
const createStorage = ({ persisted, granted }: { persisted: boolean; granted: boolean }) => ({
  persisted: vi.fn(() => Promise.resolve(persisted)),
  persist: vi.fn(() => Promise.resolve(granted)),
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('requestPersistentStorage (AC-24)', () => {
  it('does not ask again when storage is already persistent', async () => {
    const storage = createStorage({ persisted: true, granted: false });
    await expect(requestPersistentStorage(storage)).resolves.toBe(true);
    expect(storage.persist).not.toHaveBeenCalled();
  });

  it.each([true, false])('returns the answer of the browser: %s', async (granted) => {
    const storage = createStorage({ persisted: false, granted });
    await expect(requestPersistentStorage(storage)).resolves.toBe(granted);
    expect(storage.persist).toHaveBeenCalledOnce();
    // The browser's own methods only work when called on the storage object.
    expect(storage.persist.mock.contexts).toEqual([storage]);
  });

  it("uses the browser's storage by default", async () => {
    const storage = createStorage({ persisted: false, granted: true });
    vi.stubGlobal('navigator', { storage });
    await expect(requestPersistentStorage()).resolves.toBe(true);
    expect(storage.persist).toHaveBeenCalledOnce();
  });

  it('returns false in a browser without the storage API (EC-22)', async () => {
    vi.stubGlobal('navigator', {});
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });

  it('returns false when the browser cannot make storage persistent (EC-22)', async () => {
    await expect(requestPersistentStorage({})).resolves.toBe(false);
    const { persisted } = createStorage({ persisted: false, granted: true });
    await expect(requestPersistentStorage({ persisted })).resolves.toBe(false);
  });

  it('returns false when a request fails (EC-22)', async () => {
    const fail = () => Promise.reject(new TypeError('Not allowed'));
    const storage = createStorage({ persisted: false, granted: true });
    await expect(requestPersistentStorage({ ...storage, persisted: fail })).resolves.toBe(false);
    await expect(requestPersistentStorage({ ...storage, persist: fail })).resolves.toBe(false);
  });
});
