import { expect, test } from '@playwright/test';

test('saves the profile on the device and keeps it after a reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Finxo' })).toBeVisible();

  await page.getByLabel('Gross monthly income').fill('5,000');
  await page.getByLabel('Monthly housing').fill('1500.50');
  await page.getByRole('button', { name: 'Save' }).click();

  const remainder = page.getByRole('region', { name: 'Left after housing' });
  await expect(page.getByRole('status')).toHaveText('Saved on this device.');
  await expect(remainder).toContainText('$3,499.50');

  // The values come back from IndexedDB after a full page reload.
  await page.reload();

  await expect(page.getByLabel('Gross monthly income')).toHaveValue('5000.00');
  await expect(page.getByLabel('Monthly housing')).toHaveValue('1500.50');
  await expect(remainder).toContainText('$3,499.50');
});
