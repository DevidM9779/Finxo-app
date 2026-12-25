import { useCallback, useState, type RefCallback } from 'react';

/** The width of the content on a 375px phone, for when the real width can't be measured. */
const DEFAULT_WIDTH = 343;

/** Measures an element: give it the ref, and the width in whole pixels follows its size. */
export function useElementWidth(): [ref: RefCallback<Element>, width: number] {
  const [width, setWidth] = useState(DEFAULT_WIDTH);

  const ref = useCallback((element: Element | null) => {
    if (!element || typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      const measured = Math.floor(entry?.contentRect.width ?? 0);
      // A hidden element has no width: keep the last useful one.
      if (measured > 0) {
        setWidth(measured);
      }
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  return [ref, width];
}
