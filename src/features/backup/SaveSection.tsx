import { useId } from 'react';

import { DownloadBackup } from '@/features/backup/DownloadBackup';
import type { FinancialProfile } from '@/schemas/profile';

/** "Save a backup": what is in the file, that it isn't encrypted, and the download. */
export function SaveSection({
  profile,
  onDownload,
}: {
  profile: FinancialProfile;
  onDownload: () => void;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="text-lg font-semibold">
        Save a backup
      </h3>
      <p>
        A file with everything you entered. Keep it somewhere safe: you can restore it on this or
        another device.
      </p>
      <p className="text-sm text-muted-foreground">
        The file isn&apos;t encrypted. Anyone who opens it can read your finances.
      </p>
      <DownloadBackup profile={profile} label="Download backup" onDownload={onDownload} />
    </section>
  );
}
