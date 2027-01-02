import { useEffect, useRef, useState } from 'react';

import type { BackupReadResult } from '@/db/backup';
import { profileRepository } from '@/db/profileRepository';
import { backupContents, runsLowered } from '@/features/backup/backupText';
import { DownloadBackup } from '@/features/backup/DownloadBackup';
import { formatDateTime } from '@/lib/format';
import { formatMonth } from '@/lib/startMonth';
import type { StoredProfile } from '@/lib/useStoredProfile';
import { Button } from '@/ui/button';
import { Sheet } from '@/ui/sheet';

export type ReadBackup = Extract<BackupReadResult, { ok: true }>;

/** What is on the device, once that is known. */
export type KnownProfile = Exclude<StoredProfile, { status: 'loading' }>;

/** What differs with what the Restore replaces. */
const VARIANTS: Record<
  KnownProfile['status'],
  { title: string; warning: string | null; restore: string; keep: string }
> = {
  ready: {
    title: 'Replace your numbers?',
    warning:
      "This replaces everything in Finxo on this device, including your scenario. You can't undo it.",
    restore: 'Replace my numbers',
    keep: 'Keep my numbers',
  },
  invalid: {
    title: "Replace the numbers that can't be read?",
    warning:
      "This deletes the numbers on this device that can't be read. They can't be downloaded first, and you can't undo it.",
    restore: 'Replace my numbers',
    keep: 'Keep my numbers',
  },
  missing: { title: 'Restore this backup?', warning: null, restore: 'Restore', keep: 'Cancel' },
};

/** The confirmation before a Restore: what is in the chosen Backup, and the write. */
export function RestoreSheet({
  backup,
  stored,
  onClose,
  onRestored,
}: {
  backup: ReadBackup;
  /** Read live, so that the sheet follows other tabs (EC-4). */
  stored: KnownProfile;
  onClose: () => void;
  onRestored: () => void;
}) {
  const keepRef = useRef<HTMLButtonElement>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  // Not `autoFocus`: it runs before the sheet opens, and opening it then focuses Close. A passive
  // effect runs after the layout effect that opens it.
  useEffect(() => {
    keepRef.current?.focus();
  }, []);

  const restore = async () => {
    setIsSaving(true);
    setHasFailed(false);
    try {
      // `save`, not `update`: it doesn't read the old row, which may be unreadable.
      await profileRepository.save(backup.profile);
    } catch {
      setHasFailed(true);
      setIsSaving(false);
      return;
    }
    onRestored();
  };

  // A write that has started can't be stopped, so closing must not suggest that it was.
  const close = () => {
    if (!isSaving) {
      onClose();
    }
  };

  const variant = VARIANTS[stored.status];
  return (
    <Sheet title={variant.title} onClose={close}>
      <div className="flex flex-col gap-2 wrap-anywhere">
        <p>
          Backup from {formatDateTime(backup.exportedAt)}, with balances from{' '}
          {formatMonth(backup.profile.startMonth)}.
        </p>
        <p>It contains {backupContents(backup.profile)}.</p>
        {backup.adjustments.map((adjustment) => (
          <p key={adjustment.kind}>{runsLowered(adjustment)}</p>
        ))}
        {variant.warning === null ? null : <p className="font-medium">{variant.warning}</p>}
      </div>
      {stored.status === 'ready' ? (
        <DownloadBackup
          profile={stored.profile}
          label="Download current numbers first"
          variant="secondary"
        />
      ) : null}
      {hasFailed ? (
        <p role="alert" className="text-sm text-destructive">
          Could not restore this backup. Nothing was changed. Please try again.
        </p>
      ) : null}
      <Button className="w-full" disabled={isSaving} onClick={() => void restore()}>
        {variant.restore}
      </Button>
      <Button
        ref={keepRef}
        variant="secondary"
        className="w-full"
        disabled={isSaving}
        onClick={close}
      >
        {variant.keep}
      </Button>
    </Sheet>
  );
}
