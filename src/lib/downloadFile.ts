/** How long the URL stays valid, because a browser can still be reading it right after the click. */
const REVOKE_AFTER_MS = 60_000;

/**
 * Offers `text` as a file. The browser doesn't report whether the user kept it. Call it directly in
 * a tap, without an `await` before it, because browsers can block other downloads.
 */
export function downloadFile(text: string, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, REVOKE_AFTER_MS);
}
