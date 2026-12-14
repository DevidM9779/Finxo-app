import Dexie, { type Table } from 'dexie';

import { v1 } from '@/db/migrations/v1';

/** The key the single v1 FinancialProfile is stored under. */
export const PROFILE_KEY = 'current';
export type ProfileKey = typeof PROFILE_KEY;

/**
 * Finxo's IndexedDB database. Rows are typed `unknown`: stored data is untrusted
 * (old versions, hand-edited backups), so repositories parse it with Zod on every read (ADR 0007).
 */
export type FinxoDb = Dexie & {
  profiles: Table<unknown, ProfileKey>;
};

export const DEFAULT_DB_NAME = 'finxo';

/** Creates a database handle with every migration applied. Tests pass a unique name. */
export function createFinxoDb(name: string = DEFAULT_DB_NAME): FinxoDb {
  const db = new Dexie(name) as FinxoDb;
  v1(db);
  return db;
}

/** The app's database. */
export const db = createFinxoDb();
