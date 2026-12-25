import { expect, test, type Page } from '@playwright/test';

/** Fills the start form as a new user, with the amounts of spec 005, AC-14. */
async function startAsNewUser(page: Page) {
  await page.goto('/');
  await expect(page).toHaveURL('/start');
  await page.getByLabel('Gross monthly income').fill('5,000');
  await page.getByLabel('Monthly housing').fill('1500.50');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL('/');
  await expect(node(page, 'Gross pay')).toBeVisible();
}

const diagram = (page: Page) => page.getByRole('group', { name: 'Diagram of your month' });

/** A Node of the diagram, by the start of its accessible name, for example "Housing, $500.00". */
const node = (page: Page, name: string) =>
  diagram(page).getByRole('button', { name: new RegExp(`^${name.replace(/[$.]/g, '\\$&')}`) });

/** Changes one field of the open sheet and saves. */
async function changeAndSave(page: Page, label: string, value: string) {
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel(label).fill(value);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved on this device.');
  await expect(sheet).toBeHidden();
}

async function expectNoSidewaysScroll(page: Page) {
  // As text, because these test files have no DOM types.
  const overflow = await page.evaluate<number>(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test('shows the month as a Sankey and keeps it after a reload', async ({ page }) => {
  await startAsNewUser(page);

  const expectAmounts = async () => {
    for (const name of [
      'Gross pay, $5,000.00 a month',
      'Federal tax, $418.33 a month',
      'Social Security, $310.00 a month',
      'Medicare, $72.50 a month',
      'Take-home pay, $4,199.17 a month',
      'Housing, $1,500.50 a month',
      'Unallocated, $2,698.67 a month',
    ]) {
      await expect(node(page, name)).toBeVisible();
    }
  };
  await expectAmounts();

  // The profile comes back from IndexedDB after a full page reload.
  await page.reload();
  await expectAmounts();

  await page.goto('/start');
  await expect(page.getByLabel('Gross monthly income')).toHaveValue('5000.00');
  await expect(page.getByLabel('Monthly housing')).toHaveValue('1500.50');
});

test('updates the Sankey after changing the state tax rate and an amount', async ({ page }) => {
  await startAsNewUser(page);

  await page.getByRole('button', { name: 'Change' }).click();
  await changeAndSave(page, 'State tax rate', '5');
  await expect(node(page, 'Take-home pay, $3,949.17')).toBeVisible();
  await expect(node(page, 'Unallocated, $2,448.67')).toBeVisible();

  await node(page, 'Housing').click();
  await changeAndSave(page, 'Housing', '4500');
  await expect(node(page, 'Shortfall, $550.83')).toBeVisible();
  await expect(node(page, 'Unallocated')).toHaveCount(0);
  await expect(
    page.getByText('An estimated $550.83 a month more goes out than comes in.'),
  ).toBeVisible();
});

test('fits small phones, with touch areas of at least 44px', async ({ page }) => {
  await startAsNewUser(page);

  const expectToFit = async () => {
    await expectNoSidewaysScroll(page);
    const nodes = await diagram(page).getByRole('button').all();
    expect(nodes).toHaveLength(7);
    for (const button of nodes) {
      const box = await button.boundingBox();
      // Browsers can report 43.99… for 44.
      expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(44);
    }
  };
  await expectToFit();

  await page.setViewportSize({ width: 320, height: 640 });
  await expect(diagram(page)).toHaveAttribute('width', '288');
  await expectToFit();

  // The sheet and its fields fit too.
  await node(page, 'Federal tax').click();
  const sheet = page.getByRole('dialog', { name: 'Federal tax' });
  for (const control of [
    sheet.getByRole('button', { name: 'Close' }),
    sheet.getByRole('button', { name: 'Save' }),
    sheet.getByLabel('Your own monthly amount'),
    sheet.getByLabel('Filing status'),
    sheet.getByLabel('State tax rate'),
  ]) {
    const box = await control.boundingBox();
    expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(44);
  }
  await expectNoSidewaysScroll(page);
});

test('opens the sheet from the keyboard, and gives the focus back', async ({ page }) => {
  await startAsNewUser(page);
  const housing = node(page, 'Housing');
  const sheet = page.getByRole('dialog', { name: 'Housing' });

  await housing.focus();
  await page.keyboard.press('Enter');
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(housing).toBeFocused();

  await page.keyboard.press('Space');
  await expect(sheet).toBeVisible();
  // A tap on the backdrop, above the sheet.
  await page.mouse.click(20, 20);
  await expect(sheet).toBeHidden();
  await expect(housing).toBeFocused();

  // The Node is gone once its amount is 0, so the focus goes to the heading.
  await housing.click();
  await changeAndSave(page, 'Housing', '0');
  await expect(housing).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Your money each month' })).toBeFocused();
});

test('opens the target of a tapped Flow', async ({ page }) => {
  await startAsNewUser(page);
  // Just left of Unallocated, where its Flow arrives.
  const box = await node(page, 'Unallocated').boundingBox();
  if (!box) {
    throw new Error('Unallocated is drawn');
  }
  await page.mouse.click(box.x - 12, box.y + box.height / 2);
  await expect(page.getByRole('dialog', { name: 'Unallocated' })).toBeVisible();
});

test('sends nothing to another origin', async ({ page, baseURL }) => {
  const elsewhere: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== baseURL) {
      elsewhere.push(request.url());
    }
  });
  await startAsNewUser(page);
  await node(page, 'Housing').click();
  await changeAndSave(page, 'Housing', '1600');
  expect(elsewhere).toEqual([]);
});
