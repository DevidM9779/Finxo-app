import { useId, useRef, useState, type ChangeEvent } from 'react';
import { flushSync } from 'react-dom';

import { readBackup } from '@/db/backup';
import { readProblem } from '@/features/backup/backupText';
import { RestoreSheet, type KnownProfile, type ReadBackup } from '@/features/backup/RestoreSheet';
import { formatDateTime } from '@/lib/format';
import { Button } from '@/ui/button';

/** "Restore a backup": choosing a file, why it can't be restored, and the confirmation. */
export function RestoreSection({
  stored,
  onRestore,
}: {
  stored: KnownProfile;
  onRestore: () => void;
}) {
  const headingId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [backup, setBackup] = useState<ReadBackup | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);
  /** The export date of the Backup that was restored. */
  const [restoredFrom, setRestoredFrom] = useState<string | null>(null);

  // Safari doesn't focus a tapped button, so the sheet can't give the focus back by itself.
  const closeSheet = () => {
    flushSync(() => {
      setBackup(null);
    });
    buttonRef.current?.focus();
  };

  const choose = async ({ target }: ChangeEvent<HTMLInputElement>) => {
    const file = target.files?.[0];
    // So that choosing the same file again is a change too (EC-1).
    target.value = '';
    if (!file) {
      return;
    }
    setProblem(null);
    setRestoredFrom(null);
    setIsReading(true);
    const result = await readBackup(file);
    setIsReading(false);
    if (result.ok) {
      setBackup(result);
    } else {
      setProblem(readProblem(result.reason));
    }
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="text-lg font-semibold">
        Restore a backup
      </h3>
      <p>
        Choose a backup file to bring your numbers back. You see what&apos;s in it before anything
        changes.
      </p>
      <Button
        ref={buttonRef}
        variant="secondary"
        className="w-full"
        disabled={isReading}
        onClick={() => inputRef.current?.click()}
      >
        Choose a backup file
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        aria-label="Backup file"
        hidden
        onChange={(event) => void choose(event)}
      />
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      {/* Always rendered: screen readers only announce changes to a status that already exists. */}
      <p role="status">
        {restoredFrom === null ? '' : `Restored your backup from ${formatDateTime(restoredFrom)}.`}
      </p>
      {backup ? (
        <RestoreSheet
          backup={backup}
          stored={stored}
          onClose={closeSheet}
          onRestored={() => {
            setRestoredFrom(backup.exportedAt);
            closeSheet();
            onRestore();
          }}
        />
      ) : null}
    </section>
  );
}
