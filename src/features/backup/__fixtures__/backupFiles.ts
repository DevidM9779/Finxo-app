import { createBackup } from '@/db/backup';
import type { FinancialProfile } from '@/schemas/profile';

export const EXPORTED_AT = new Date('2026-12-24T18:30:15.250Z');

export const fileWith = (text: string, name = 'finxo-backup-2026-12-24.json') =>
  new File([text], name, { type: 'application/json' });

/** A Backup of `profile`, as a chosen file. */
export const backupFile = (profile: FinancialProfile) =>
  fileWith(createBackup(profile, EXPORTED_AT));
