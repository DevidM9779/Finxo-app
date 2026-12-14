import '@testing-library/jest-dom/vitest';
// jsdom has no IndexedDB: provide an in-memory implementation for Dexie.
import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
