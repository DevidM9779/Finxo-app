import { PROFILE_SCHEMA_VERSION } from '@/db/database';
import { BackupHeaderSchema, BackupSchema, type Backup } from '@/schemas/backup';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

/**
 * Creates and reads Backups: JSON files that hold the FinancialProfile (spec 004, ADR 0020).
 * Everything happens on the device. Nothing here saves a profile or uses the network.
 */

/** The largest file that is read: 1 MB. */
export const MAX_BACKUP_BYTES = 1_048_576;

/** The most growth simulation runs a Backup can bring in, so that a file can't slow the app down. */
export const MAX_IMPORTED_RUNS = 1_000;

/** Something that was changed while reading, so the screen can tell the user. */
export interface BackupAdjustment {
  kind: 'runs-lowered';
  from: number;
  to: number;
}

export type BackupReadResult =
  | { ok: true; profile: FinancialProfile; exportedAt: string; adjustments: BackupAdjustment[] }
  | { ok: false; reason: 'too-large' | 'not-a-backup' | 'newer-version' | 'invalid-profile' };

/** The text of a Backup file. It is not encrypted, and the UI must say so. */
export function createBackup(profile: FinancialProfile, exportedAt: Date): string {
  const backup: Backup = {
    app: 'finxo',
    schemaVersion: PROFILE_SCHEMA_VERSION,
    exportedAt: exportedAt.toISOString(),
    profile,
  };
  return JSON.stringify(backup);
}

/** The file's JSON, or `undefined` if it can't be read or isn't JSON. */
async function readJson(file: Blob): Promise<unknown> {
  try {
    return JSON.parse(await file.text()) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * Reads a Backup without saving it. To restore it, pass the profile to `profileRepository.save()`.
 * The file is untrusted: anything wrong with it gives a reason, never an exception.
 */
export async function readBackup(file: Blob): Promise<BackupReadResult> {
  if (file.size > MAX_BACKUP_BYTES) {
    return { ok: false, reason: 'too-large' };
  }
  const json = await readJson(file);
  const header = BackupHeaderSchema.safeParse(json);
  if (!header.success) {
    return { ok: false, reason: 'not-a-backup' };
  }
  // Checked before the rest of the envelope, because a newer version may change it.
  if (header.data.schemaVersion > PROFILE_SCHEMA_VERSION) {
    return { ok: false, reason: 'newer-version' };
  }
  const backup = BackupSchema.safeParse(json);
  if (!backup.success) {
    return { ok: false, reason: 'not-a-backup' };
  }
  const result = FinancialProfileSchema.safeParse(backup.data.profile);
  if (!result.success) {
    return { ok: false, reason: 'invalid-profile' };
  }
  return { ok: true, exportedAt: backup.data.exportedAt, ...lowerRuns(result.data) };
}

/** Lowers the run count to `MAX_IMPORTED_RUNS` if it is higher, and reports it. */
function lowerRuns(profile: FinancialProfile): {
  profile: FinancialProfile;
  adjustments: BackupAdjustment[];
} {
  const { runs } = profile.assumptions;
  if (runs <= MAX_IMPORTED_RUNS) {
    return { profile, adjustments: [] };
  }
  return {
    profile: { ...profile, assumptions: { ...profile.assumptions, runs: MAX_IMPORTED_RUNS } },
    adjustments: [{ kind: 'runs-lowered', from: runs, to: MAX_IMPORTED_RUNS }],
  };
}
