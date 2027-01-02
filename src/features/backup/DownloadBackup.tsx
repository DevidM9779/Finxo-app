import { useState } from 'react';

import { createBackup } from '@/db/backup';
import { backupFileName } from '@/features/backup/backupText';
import { downloadFile } from '@/lib/downloadFile';
import type { FinancialProfile } from '@/schemas/profile';
import { Button } from '@/ui/button';

/** A button that downloads the profile as a Backup, and a status that names the file. */
export function DownloadBackup({
  profile,
  label,
  variant,
  onDownload,
}: {
  profile: FinancialProfile;
  label: string;
  variant?: 'primary' | 'secondary';
  onDownload?: () => void;
}) {
  const [fileName, setFileName] = useState<string | null>(null);

  const download = () => {
    const now = new Date();
    const name = backupFileName(now);
    // Directly in the tap: browsers can block a download that doesn't come from one.
    downloadFile(createBackup(profile, now), name, 'application/json');
    setFileName(name);
    onDownload?.();
  };

  return (
    <div className="flex flex-col gap-2">
      <Button variant={variant} className="w-full" onClick={download}>
        {label}
      </Button>
      {/* Always rendered: screen readers only announce changes to a status that already exists. */}
      <p role="status" className="text-sm wrap-anywhere text-muted-foreground">
        {fileName === null ? '' : `Created ${fileName}. Check that it's in your downloads.`}
      </p>
    </div>
  );
}
