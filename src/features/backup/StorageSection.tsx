import { useId, useState } from 'react';

import type { StorageStatus } from '@/db/persistentStorage';
import { Button } from '@/ui/button';

const STATUS_TEXTS: Record<StorageStatus, string> = {
  kept: "Your browser agreed to keep Finxo's data when the device runs low on space. Clearing your browsing data still deletes it, so keep a backup.",
  'not-kept':
    "Your browser may clear Finxo's data when the device runs low on space, or when you haven't visited for a while. Keep a backup.",
  unsupported: "This browser can't say whether it keeps Finxo's data. Keep a backup.",
};

const REFUSED =
  "Your browser didn't agree this time. That is common for sites you've just started using. A backup file is the safer copy.";

/** "Storage on this device": whether the browser keeps the data, and a button that asks it to. */
export function StorageSection({
  status,
  onAsk,
}: {
  status: StorageStatus | null;
  onAsk: () => Promise<boolean>;
}) {
  const headingId = useId();
  const [isAsking, setIsAsking] = useState(false);
  const [wasRefused, setWasRefused] = useState(false);

  const ask = async () => {
    setIsAsking(true);
    setWasRefused(false);
    const agreed = await onAsk();
    setWasRefused(!agreed);
    setIsAsking(false);
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="text-lg font-semibold">
        Storage on this device
      </h3>
      {/* Always rendered: screen readers only announce changes to a status that already exists. */}
      <div role="status" className="flex flex-col gap-2">
        {status === null ? null : <p>{STATUS_TEXTS[status]}</p>}
        {wasRefused && status === 'not-kept' ? (
          <p className="text-sm text-muted-foreground">{REFUSED}</p>
        ) : null}
      </div>
      {status === 'not-kept' ? (
        <Button
          variant="secondary"
          className="w-full"
          disabled={isAsking}
          onClick={() => void ask()}
        >
          Ask browser to keep my data
        </Button>
      ) : null}
    </section>
  );
}
