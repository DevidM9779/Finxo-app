import { db as appDb, PROFILE_KEY, PROFILE_SCHEMA_VERSION, type FinxoDb } from '@/db/database';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

/** Thrown when the stored FinancialProfile no longer matches the schema. */
export class StoredProfileInvalidError extends Error {
  constructor(cause: unknown) {
    super('The saved financial profile on this device is invalid and could not be loaded.', {
      cause,
    });
    this.name = 'StoredProfileInvalidError';
  }
}

/** Thrown instead of writing over data of a newer version of the app (spec 009, EC-12). */
export class NewerDatabaseError extends Error {
  constructor() {
    super('A newer version of the app has upgraded the data on this device. Reload to update.');
    this.name = 'NewerDatabaseError';
  }
}

export interface ProfileRepository {
  /**
   * The saved profile, or `null` if none has been saved yet. Throws `StoredProfileInvalidError` on
   * bad data, and on a database that a newer version of the app has upgraded.
   */
  load(): Promise<FinancialProfile | null>;
  /**
   * Validates and saves the profile, replacing any previous one. Throws `NewerDatabaseError` if a
   * newer version of the app has upgraded the database.
   */
  save(profile: FinancialProfile): Promise<void>;
  /**
   * Reads the saved profile (`null` if there is none), applies `change`, then validates, saves and
   * returns the result, all in one transaction. Use it for every edit: two edits that start at the
   * same time are applied one after the other, so neither is lost. If anything fails, nothing is
   * saved. `change` must be synchronous and must not modify its argument.
   */
  update(change: (current: FinancialProfile | null) => FinancialProfile): Promise<FinancialProfile>;
}

export function createProfileRepository(db: FinxoDb): ProfileRepository {
  // Dexie also opens a database that is newer than the app. Its native version is ten times ours.
  // Only call it inside a transaction, which has the database open.
  const isNewer = () => Math.floor(db.backendDB().version / 10) > PROFILE_SCHEMA_VERSION;

  const load = async (): Promise<FinancialProfile | null> => {
    const stored: unknown = await db.transaction('r', db.profiles, async () => {
      // Before parsing: the schema drops fields that a newer version added.
      if (isNewer()) {
        throw new StoredProfileInvalidError(new NewerDatabaseError());
      }
      return db.profiles.get(PROFILE_KEY);
    });
    if (stored === undefined) {
      return null;
    }
    const result = FinancialProfileSchema.safeParse(stored);
    if (!result.success) {
      throw new StoredProfileInvalidError(result.error);
    }
    return result.data;
  };

  const save = async (profile: FinancialProfile): Promise<FinancialProfile> => {
    const valid = FinancialProfileSchema.parse(profile);
    await db.transaction('rw', db.profiles, async () => {
      if (isNewer()) {
        throw new NewerDatabaseError();
      }
      await db.profiles.put(valid, PROFILE_KEY);
    });
    return valid;
  };

  return {
    load,

    async save(profile) {
      await save(profile);
    },

    update(change) {
      return db.transaction('rw', db.profiles, async () => save(change(await load())));
    },
  };
}

/** The repository bound to the app's database. */
export const profileRepository = createProfileRepository(appDb);
