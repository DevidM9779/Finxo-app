/** The same sentence or amount without and with the Changes, one under the other. */
export function SideLines({ before, after }: { before: string | null; after: string | null }) {
  return (
    <>
      {before === null ? null : <p className="wrap-anywhere tabular-nums">No changes: {before}</p>}
      {after === null ? null : <p className="wrap-anywhere tabular-nums">With changes: {after}</p>}
    </>
  );
}
