import { z } from 'zod';

/**
 * Schemas for the envelope of a Backup file (spec 004, ADR 0020). Glossary term: Backup.
 * A file is untrusted, so it is checked in steps: the header, then the whole envelope, then the
 * profile inside it with `FinancialProfileSchema`.
 */

/** What every Backup has, in every version. It says which version the rest of the file follows. */
export const BackupHeaderSchema = z.object({
  app: z.literal('finxo'),
  /** Version 1 of the profile had no Backups. */
  schemaVersion: z.int().min(2),
});

/** The whole envelope. The profile is checked on its own, so a problem in it has its own reason. */
export const BackupSchema = BackupHeaderSchema.extend({
  /** ISO 8601, in UTC. */
  exportedAt: z.iso.datetime(),
  profile: z.unknown().optional(),
});
export type Backup = z.infer<typeof BackupSchema>;
