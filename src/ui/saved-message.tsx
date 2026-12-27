/**
 * Says that a Save worked. Render it always: screen readers only announce changes to a status that
 * already exists.
 */
export function SavedMessage({ isShown }: { isShown: boolean }) {
  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-4 flex justify-center">
      {isShown ? (
        <p className="rounded-full bg-foreground px-4 py-2 text-sm text-background">
          Saved on this device.
        </p>
      ) : null}
    </div>
  );
}
