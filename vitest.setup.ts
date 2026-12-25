import '@testing-library/jest-dom/vitest';
// jsdom has no IndexedDB: provide an in-memory implementation for Dexie.
import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom has <dialog> but can't open it: provide the parts that don't need a real screen. The focus
// trap, Escape and the backdrop are tested in a real browser (tests/e2e).
const focusedBefore = new WeakMap<HTMLDialogElement, Element | null>();
HTMLDialogElement.prototype.showModal = function showModal() {
  focusedBefore.set(this, document.activeElement);
  this.open = true;
};
HTMLDialogElement.prototype.close = function close() {
  if (!this.open) {
    return;
  }
  this.open = false;
  // Browsers give the focus back to where it was.
  const previous = focusedBefore.get(this);
  if (previous instanceof HTMLElement || previous instanceof SVGElement) {
    previous.focus();
  }
  // They report the closing after the current code has finished.
  queueMicrotask(() => this.dispatchEvent(new Event('close')));
};

afterEach(() => {
  cleanup();
});
