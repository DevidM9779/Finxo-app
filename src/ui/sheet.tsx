import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';

/**
 * A bottom sheet on the browser's own modal `<dialog>`, which traps the focus, closes on Escape and
 * gives the focus back afterwards. It is open for as long as it is rendered: `onClose` asks the
 * parent to stop rendering it.
 */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressStartedOnBackdrop = useRef(false);

  // A layout effect cleans up before React removes the dialog. Closing it only after that would
  // lose the focus instead of giving it back.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="mx-auto mt-auto mb-0 max-h-[85dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-2xl border border-b-0 border-border bg-background text-foreground shadow-lg backdrop:bg-black/50"
      onCancel={(event) => {
        // Escape. If the browser closed the dialog, the parent would hear about it a moment later,
        // and a key pressed in between would be lost.
        event.preventDefault();
        onClose();
      }}
      onClose={(event) => {
        // Browsers can still close it without asking first. The event arrives a moment later: by
        // then, StrictMode has opened the dialog again.
        if (!event.currentTarget.open) {
          onClose();
        }
      }}
      onPointerDown={(event) => {
        pressStartedOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        // The content covers the whole dialog, so only the backdrop reports the dialog itself. A
        // drag that selects text can also end there, and must not drop what the user typed.
        if (event.target === event.currentTarget && pressStartedOnBackdrop.current) {
          onClose();
        }
      }}
    >
      <div className="flex flex-col gap-4 px-4 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-2">
          <h2 id={titleId} className="min-w-0 text-xl font-semibold wrap-anywhere">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close"
            className="-mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
            onClick={onClose}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 stroke-current stroke-2">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
