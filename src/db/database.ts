import Dexie, { type Table } from 'dexie';

import { v1 } from '@/db/migrations/v1';
import { v2 } from '@/db/migrations/v2';

/** The key the single FinancialProfile is stored under. */
export const PROFILE_KEY = 'current';
export type ProfileKey = typeof PROFILE_KEY;

/**
 * The version of the FinancialProfile's shape. It equals the newest Dexie version, and every Backup
 * carries it (ADR 0020).
 */
export const PROFILE_SCHEMA_VERSION = 2;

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
  v2(db);
  return db;
}

/** The app's database. */
export const db = createFinxoDb();
