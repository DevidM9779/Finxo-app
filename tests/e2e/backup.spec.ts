import { readFile, writeFile } from 'node:fs/promises';

import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';

/** The journey of spec 009: keeping a Backup, and restoring it. */

const DECEMBER = new Date('2026-12-15T12:00:00');
const FILE_NAME = 'finxo-backup-2026-12-15.json';
const RESTORED = /^Restored your backup from December 15, 2026 at 12:00\sPM\.$/;

/** Requests to another origin. There must be none (AC-21). */
let elsewhere: string[] = [];

function watchRequests(context: BrowserContext, baseURL: string | undefined) {
  context.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== baseURL) {
      elsewhere.push(request.url());
    }
  });
}

test.beforeEach(async ({ page, context, baseURL }) => {
  elsewhere = [];
  watchRequests(context, baseURL);
  // Sets the date and leaves the timers running.
  await page.clock.setFixedTime(DECEMBER);
});

test.afterEach(() => {
  expect(elsewhere).toEqual([]);
});

const sheet = (page: Page) => page.getByRole('dialog');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
const node = (page: Page, name: string) =>
  page
    .getByRole('group', { name: 'Diagram of your month' })
    .getByRole('button', { name, exact: true });

const housing = (amount: string) => `Housing, ${amount} a month`;

/** Quick start: gross pay $5,000.00 and housing $1,500.50. */
async function startAsNewUser(page: Page) {
  await page.goto('/');
  await page.getByLabel('Gross monthly income').fill('5,000');
  await page.getByLabel('Monthly housing').fill('1500.50');
  await button(page, 'Save').click();
  await expect(node(page, housing('$1,500.50'))).toBeVisible();
}

async function openBackup(page: Page) {
  await link(page, 'Your numbers').click();
  await link(page, 'Keep a backup').click();
  await expect(page.getByRole('heading', { name: 'Backup and restore' })).toBeVisible();
}

/** Downloads with `name`, checks the file's name, and returns where it is. */
async function download(page: Page, name = 'Download backup') {
  const started = page.waitForEvent('download');
  await button(page, name).click();
  const file = await started;
  expect(file.suggestedFilename()).toBe(FILE_NAME);
  return file.path();
}

async function chooseFile(page: Page, path: string) {
  const opened = page.waitForEvent('filechooser');
  await button(page, 'Choose a backup file').click();
  await (await opened).setFiles(path);
}

async function setHousing(page: Page, amount: string) {
  await page.goto('/numbers');
  await page.getByRole('button', { name: /^Housing/ }).click();
  await sheet(page).getByRole('textbox', { name: 'Monthly amount' }).fill(amount);
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet(page)).toBeHidden();
}

test('brings the numbers to another device', async ({ page, browser, baseURL }) => {
  await startAsNewUser(page);
  await openBackup(page);
  const path = await download(page);
  await expect(
    page.getByText(`Created ${FILE_NAME}. Check that it's in your downloads.`),
  ).toBeVisible();
  const backup: unknown = JSON.parse(await readFile(path, 'utf8'));
  expect(backup).toMatchObject({ app: 'finxo', profile: { startMonth: '2026-12' } });

  const other = await browser.newContext({ baseURL });
  watchRequests(other, baseURL);
  const device = await other.newPage();
  await device.clock.setFixedTime(DECEMBER);
  await device.goto('/');
  await link(device, 'Restore it').click();
  await chooseFile(device, path);
  await expect(sheet(device)).toHaveAccessibleName('Restore this backup?');
  await button(device, 'Restore').click();
  await expect(device.getByText(RESTORED)).toBeVisible();

  await link(device, 'See your month').click();
  for (const reload of [false, true]) {
    if (reload) {
      await device.reload();
    }
    await expect(node(device, 'Gross pay, $5,000.00 a month')).toBeVisible();
    await expect(node(device, housing('$1,500.50'))).toBeVisible();
  }
  await other.close();
});

test('replaces the numbers only after a confirmation, in every tab', async ({ page, context }) => {
  await startAsNewUser(page);
  await openBackup(page);
  const path = await download(page);
  await setHousing(page, '900');
  const second = await context.newPage();
  await second.goto('/');
  await expect(node(second, housing('$900.00'))).toBeVisible();

  await page.goto('/backup');
  await chooseFile(page, path);
  await expect(sheet(page)).toHaveAccessibleName('Replace your numbers?');
  await expect(button(page, 'Keep my numbers')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await expect(button(page, 'Choose a backup file')).toBeFocused();

  // The same file again.
  await chooseFile(page, path);
  await expect(sheet(page)).toBeVisible();
  // Above the sheet is the backdrop.
  await page.mouse.click(5, 5);
  await expect(sheet(page)).toBeHidden();
  await expect(node(second, housing('$900.00'))).toBeVisible();

  await chooseFile(page, path);
  await button(page, 'Replace my numbers').click();
  await expect(sheet(page)).toBeHidden();
  await expect(page.getByText(RESTORED)).toBeVisible();
  await expect(node(second, housing('$1,500.50'))).toBeVisible();
});

test('refuses a file that is not a Backup', async ({ page }, testInfo) => {
  await startAsNewUser(page);
  await openBackup(page);
  const path = testInfo.outputPath('notes.json');
  await writeFile(path, 'Rent: 1500');

  await chooseFile(page, path);

  await expect(page.getByRole('alert')).toHaveText(
    "This isn't a Finxo backup file. Nothing was changed.",
  );
  await expect(sheet(page)).toBeHidden();
  await link(page, 'See your month').click();
  await expect(node(page, housing('$1,500.50'))).toBeVisible();
});

test('asks the browser to keep the data', async ({ page }) => {
  // A browser that refuses the first time and then agrees. As text: these files have no DOM types.
  await page.addInitScript(`
    let isKept = false;
    const answers = [false, true];
    StorageManager.prototype.persisted = () => Promise.resolve(isKept);
    StorageManager.prototype.persist = () => {
      isKept = answers.shift() ?? true;
      return Promise.resolve(isKept);
    };
  `);
  await page.goto('/backup');
  const storage = page.getByRole('region', { name: 'Storage on this device' });
  const ask = button(page, 'Ask browser to keep my data');
  await expect(storage).toContainText('Your browser may clear');

  await ask.click();
  await expect(storage.getByRole('status')).toContainText("Your browser didn't agree this time.");

  await ask.click();
  await expect(storage.getByRole('status')).toContainText('Your browser agreed to keep');
  await expect(ask).toHaveCount(0);
});

test('replaces numbers that can no longer be read', async ({ page }) => {
  await startAsNewUser(page);
  await openBackup(page);
  const path = await download(page);
  await page.evaluate(`new Promise((resolve, reject) => {
    const open = indexedDB.open('finxo');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const write = database.transaction('profiles', 'readwrite');
      write.objectStore('profiles').put({ startMonth: 'December' }, 'current');
      write.oncomplete = () => resolve(database.close());
      write.onerror = () => reject(write.error);
    };
  })`);

  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText("can't be read");
  await link(page, 'Restore a backup').click();
  await chooseFile(page, path);
  await expect(sheet(page)).toHaveAccessibleName("Replace the numbers that can't be read?");
  await button(page, 'Replace my numbers').click();
  await expect(page.getByText(RESTORED)).toBeVisible();

  await link(page, 'See your month').click();
  await expect(node(page, housing('$1,500.50'))).toBeVisible();
});

async function expectNoSidewaysScroll(page: Page) {
  // As text, because these test files have no DOM types.
  const overflow = await page.evaluate<number>(
    `Math.max(...[document.documentElement, ...document.querySelectorAll('dialog')].map(
      (element) => element.scrollWidth - element.clientWidth))`,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Every link and button in `area` is at least 44px tall (AC-22). */
async function expectTouchAreas(area: Locator, atLeast: number) {
  const controls = await area.locator('button, a').filter({ visible: true }).all();
  // So that a selector that finds nothing can't pass.
  expect(controls.length).toBeGreaterThanOrEqual(atLeast);
  for (const control of controls) {
    const box = await control.boundingBox();
    // Browsers can report 43.99… for 44.
    expect(Math.round(box?.height ?? 0), await control.innerText()).toBeGreaterThanOrEqual(44);
  }
}

test('fits small phones, and restores from the keyboard', async ({ page }) => {
  await startAsNewUser(page);
  await openBackup(page);
  const path = await download(page);

  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 667 });
    await page.goto('/backup');
    await download(page);
    // 2 links and 2 buttons.
    await expectTouchAreas(page.getByRole('main'), 4);
    await expectNoSidewaysScroll(page);

    await chooseFile(page, path);
    await expect(sheet(page)).toBeVisible();
    // Close, the download, and the two answers.
    await expectTouchAreas(sheet(page), 4);
    await download(page, 'Download current numbers first');
    await expectNoSidewaysScroll(page);
    await button(page, 'Keep my numbers').press('Enter');
    await expect(sheet(page)).toBeHidden();
  }

  await button(page, 'Choose a backup file').focus();
  const opened = page.waitForEvent('filechooser');
  await page.keyboard.press('Enter');
  await (await opened).setFiles(path);
  await button(page, 'Replace my numbers').press('Enter');
  await expect(page.getByText(RESTORED)).toBeVisible();
});
