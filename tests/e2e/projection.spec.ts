import { expect, test, type Locator, type Page } from '@playwright/test';

/** The journey of spec 007: from quick start to "Your future if nothing changes". */

const DECEMBER = new Date('2026-12-15T12:00:00');

/** Requests to another origin. There must be none (AC-28). */
let elsewhere: string[] = [];

test.beforeEach(async ({ page, context, baseURL }) => {
  elsewhere = [];
  // On the context, so that the worker's requests are seen too.
  context.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== baseURL) {
      elsewhere.push(request.url());
    }
  });
  // Sets the date and leaves the timers running.
  await page.clock.setFixedTime(DECEMBER);
  await startAsNewUser(page);
});

test.afterEach(() => {
  expect(elsewhere).toEqual([]);
});

/** Quick start with `starterProfile`: gross pay $5,000.00 and housing $1,500.50. */
async function startAsNewUser(page: Page) {
  await page.goto('/');
  await page.getByLabel('Gross monthly income').fill('5,000');
  await page.getByLabel('Monthly housing').fill('1500.50');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'See your future' })).toBeVisible();
}

const sheet = (page: Page) => page.getByRole('dialog');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => page.getByRole('textbox', { name });
const choose = (page: Page, name: string) =>
  sheet(page).getByRole('radio', { name, exact: true }).check();
const netWorth = (page: Page) => page.getByRole('region', { name: 'Net worth' });

async function seeFuture(page: Page) {
  await page.getByRole('link', { name: 'See your future' }).click();
  await expect(page).toHaveURL('/projection');
}

async function enterBirthYear(page: Page) {
  await field(page, 'Birth year').fill('1986');
  await button(page, 'Show my future').click();
}

/** Adds the mortgage of spec 006, AC-12, whose payment is already in Housing. */
async function addMortgage(page: Page) {
  await page.getByRole('link', { name: 'Your numbers' }).first().click();
  await button(page, 'Add debt').click();
  await sheet(page).getByLabel('Type').selectOption('Mortgage');
  await field(page, 'Balance in December 2026').fill('200,000');
  await field(page, 'APR').fill('6');
  await choose(page, 'Months left');
  await field(page, 'Number of months').fill('360');
  await choose(page, 'Yes, in Housing ($1,500.50)');
  await button(page, 'Save').click();
  await expect(sheet(page)).toBeHidden();
}

test('shows where the profile leads, and follows its changes', async ({ page }) => {
  await seeFuture(page);
  await enterBirthYear(page);
  // The real worker.
  await expect(netWorth(page).getByText('By the end of 2053, the year you turn 67')).toBeVisible();
  await expect(netWorth(page).getByRole('list', { name: 'Net worth at the end' })).toContainText(
    /Pessimistic.*\$[\d,]+.*Median.*\$[\d,]+.*Optimistic.*\$[\d,]+/,
  );
  await expect(netWorth(page).getByText(/the \$2,698\.67 a month/)).toBeVisible();

  await addMortgage(page);
  await seeFuture(page);
  await expect(page.getByText(/^Paid off in November 2056/)).toBeVisible();

  await page.getByRole('radio', { name: 'Nominal' }).check();
  await expect(page.getByText(/^Paid off in November 2056.*\$231,677$/)).toBeVisible();

  await page.reload();
  await expect(netWorth(page)).toBeVisible();
  await expect(field(page, 'Birth year')).toHaveCount(0);

  await button(page, 'Change').click();
  await field(page, 'Target age').fill('60');
  await button(page, 'Save').click();
  await expect(netWorth(page).getByText('By the end of 2046, the year you turn 60')).toBeVisible();
});

async function expectNoSidewaysScroll(page: Page) {
  // As text, because these test files have no DOM types.
  const overflow = await page.evaluate<number>(
    `Math.max(...[document.documentElement, ...document.querySelectorAll('dialog')].map(
      (element) => element.scrollWidth - element.clientWidth))`,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Every link, button, field and choice in `area` is at least 44px tall (AC-29). */
async function expectTouchAreas(area: Locator, atLeast: number) {
  const controls = await area
    .locator('button, a, select, summary, input:not([type="radio"]), label:has(input)')
    .filter({ visible: true })
    .all();
  // So that a selector that finds nothing can't pass.
  expect(controls.length).toBeGreaterThanOrEqual(atLeast);
  for (const control of controls) {
    const box = await control.boundingBox();
    // Browsers can report 43.99… for 44.
    expect(Math.round(box?.height ?? 0), await control.innerText()).toBeGreaterThanOrEqual(44);
  }
}

test('fits small phones, with touch areas of at least 44px', async ({ page }) => {
  await seeFuture(page);
  await expect(field(page, 'Birth year')).toBeVisible();
  // Both links, both fields and "Show my future".
  await expectTouchAreas(page.getByRole('main'), 4);
  await enterBirthYear(page);
  await addMortgage(page);
  await seeFuture(page);
  await expect(netWorth(page)).toBeVisible();

  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 667 });
    // 3 links, 2 views, 1 table and "Change".
    await expectTouchAreas(page.getByRole('main'), 7);
    await expectNoSidewaysScroll(page);

    // With the tables open, in the longer amounts.
    await page.getByRole('radio', { name: 'Nominal' }).check();
    const tables = page.getByText('Show as a table');
    for (const table of await tables.all()) {
      await table.click();
    }
    await expectNoSidewaysScroll(page);
    for (const table of await tables.all()) {
      await table.click();
    }

    await button(page, 'Change').click();
    await choose(page, 'Set a percentage');
    // Close, 4 fields, 2 choices, the select and Save.
    await expectTouchAreas(sheet(page), 9);
    await expectNoSidewaysScroll(page);
    await button(page, 'Close').click();
    await button(page, 'Discard').click();
    await expect(sheet(page)).toBeHidden();
  }
});
