import { useCallback, useEffect, useState, type RefObject } from 'react';

/** How long the message after a Save stays on the screen. */
const SAVED_MESSAGE_MS = 4_000;

/**
 * The "Saved on this device." message of a screen, and where the focus goes after a Save.
 *
 * Closing a sheet gives the focus back to what opened it. If that is gone, because the item was
 * removed or its amount is now 0, the focus is nowhere, so it goes to the screen's heading.
 */
export function useSavedMessage({
  headingRef,
  sheetIsOpen,
  content,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  sheetIsOpen: boolean;
  /** What the screen shows. It can change a moment after the Save, and only then remove the row. */
  content: unknown;
}) {
  const [isShown, setIsShown] = useState(false);

  useEffect(() => {
    if (!isShown) {
      return;
    }
    const timer = setTimeout(() => {
      setIsShown(false);
    }, SAVED_MESSAGE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [isShown]);

  useEffect(() => {
    if (isShown && !sheetIsOpen && document.activeElement === document.body) {
      headingRef.current?.focus();
    }
  }, [isShown, sheetIsOpen, content, headingRef]);

  const show = useCallback(() => {
    setIsShown(true);
  }, []);
  const hide = useCallback(() => {
    setIsShown(false);
  }, []);
  return { isShown, show, hide };
}
