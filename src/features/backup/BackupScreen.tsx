import { Link } from 'react-router';

import { RestoreSection } from '@/features/backup/RestoreSection';
import { SaveSection } from '@/features/backup/SaveSection';
import { StorageSection } from '@/features/backup/StorageSection';
import { useStorageStatus } from '@/features/backup/useStorageStatus';
import { useStoredProfile } from '@/lib/useStoredProfile';
import { UnreadableProfile } from '@/ui/unreadable-profile';

const LINK_CLASS =
  'inline-flex min-h-11 items-center rounded-md font-medium underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50';

/**
 * "Backup and restore". One tree for every status of the stored profile, so that the sections keep
 * their state when a Restore changes it.
 */
export function BackupScreen() {
  const stored = useStoredProfile();
  const storage = useStorageStatus();
  if (stored.status === 'loading') {
    return <p className="text-muted-foreground">Loading…</p>;
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <h2 className="text-xl font-semibold">Backup and restore</h2>
          {stored.status === 'ready' ? (
            <nav className="flex flex-wrap gap-x-4">
              <Link to="/numbers" className={LINK_CLASS}>
                Your numbers
              </Link>
              <Link to="/" className={LINK_CLASS}>
                See your month
              </Link>
            </nav>
          ) : null}
          {stored.status === 'missing' ? (
            <nav>
              <Link to="/start" className={LINK_CLASS}>
                Start with rough numbers
              </Link>
            </nav>
          ) : null}
        </div>
        {stored.status === 'invalid' ? <UnreadableProfile restoreLink={false} /> : null}
      </div>
      {stored.status === 'ready' ? (
        <SaveSection profile={stored.profile} onDownload={() => void storage.ask()} />
      ) : null}
      <RestoreSection stored={stored} onRestore={() => void storage.ask()} />
      <StorageSection status={storage.status} onAsk={storage.ask} />
    </div>
  );
}
