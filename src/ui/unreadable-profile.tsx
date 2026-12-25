/** Shown when the stored FinancialProfile fails validation. The stored data is left as it is. */
export function UnreadableProfile() {
  return (
    <p role="alert">
      The numbers saved on this device can&apos;t be read. Nothing was changed or deleted.
    </p>
  );
}
