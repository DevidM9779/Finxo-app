import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { downloadFile } from '@/lib/downloadFile';

const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:finxo/1');
const revokeObjectURL = vi.fn<(url: string) => void>();
const clicked: { href: string; download: string; attached: boolean }[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  clicked.length = 0;
  // jsdom has neither function.
  Object.assign(URL, { createObjectURL, revokeObjectURL });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicked.push({
      href: this.getAttribute('href') ?? '',
      download: this.download,
      attached: this.isConnected,
    });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
});

describe('downloadFile (spec 009: AC-5)', () => {
  it('clicks a link to the text once, and removes it', async () => {
    downloadFile('{"a":1}', 'numbers.json', 'application/json');

    expect(clicked).toEqual([{ href: 'blob:finxo/1', download: 'numbers.json', attached: true }]);
    expect(document.querySelector('a')).toBeNull();
    const blob = createObjectURL.mock.calls[0]?.[0];
    expect(blob?.type).toBe('application/json');
    vi.useRealTimers();
    await expect(blob?.text()).resolves.toBe('{"a":1}');
  });

  it('keeps the URL for 60 seconds, then revokes it', () => {
    downloadFile('text', 'a.txt', 'text/plain');

    vi.advanceTimersByTime(59_999);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:finxo/1');
  });
});
