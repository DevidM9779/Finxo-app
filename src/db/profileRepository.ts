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
}

export function createProfileRepository(db: FinxoDb): ProfileRepository {
  return {
    async load() {
      const stored = await db.profiles.get(PROFILE_KEY);
      if (stored === undefined) {
        return null;
      }
      const result = FinancialProfileSchema.safeParse(stored);
      if (!result.success) {
        throw new StoredProfileInvalidError(result.error);
      }
      return result.data;
    },

    async save(profile) {
      const valid = FinancialProfileSchema.parse(profile);
      await db.profiles.put(valid, PROFILE_KEY);
    },
  };
}

/** The repository bound to the app's database. */
export const profileRepository = createProfileRepository(appDb);
