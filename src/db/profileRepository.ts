import { db as appDb, PROFILE_KEY, type FinxoDb } from '@/db/database';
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

export interface ProfileRepository {
  /** The saved profile, or `null` if none has been saved yet. Throws `StoredProfileInvalidError` on bad data. */
  load(): Promise<FinancialProfile | null>;
  /** Validates and saves the profile, replacing any previous one. */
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
  const load = async (): Promise<FinancialProfile | null> => {
    const stored = await db.profiles.get(PROFILE_KEY);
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
    await db.profiles.put(valid, PROFILE_KEY);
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
