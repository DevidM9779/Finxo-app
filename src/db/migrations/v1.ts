import type Dexie from 'dexie';

/**
 * Version 1: the initial schema.
 *
 * - `profiles`: the FinancialProfile, stored under an outbound key (no key inside the object).
 *   v1 keeps a single profile under the key `'current'` (see `PROFILE_KEY` in `../database`).
 *
 * Never edit this file once released: add a new `vN.ts` instead (CLAUDE.md).
 */
export function v1(db: Dexie): void {
  db.version(1).stores({
    profiles: '',
  });
}
