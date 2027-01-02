import { Link } from 'react-router';

/**
 * Shown when the stored FinancialProfile fails validation. The stored data is left as it is.
 * `restoreLink` is off where the Restore already is.
 */
export function UnreadableProfile({ restoreLink = true }: { restoreLink?: boolean }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <p role="alert">
        The numbers saved on this device can&apos;t be read. Nothing was changed or deleted.
      </p>
      {restoreLink ? (
        <Link
          to="/backup"
          className="inline-flex min-h-11 items-center rounded-md font-medium underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          Restore a backup
        </Link>
      ) : null}
    </div>
  );
}
