import { expect, test, type Locator, type Page } from '@playwright/test';

/** The journeys of spec 006: filling in "Your numbers", and updating balances months later. */

const DECEMBER = new Date('2026-12-15T12:00:00');
const MARCH = new Date('2027-03-15T12:00:00');

/** Requests to another origin. Every test checks that there were none (AC-27). */
let elsewhere: string[] = [];

test.beforeEach(async ({ page, baseURL }) => {
  elsewhere = [];
  page.on('request', (request) => {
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
  await expect(node(page, 'Gross pay')).toBeVisible();
}

/** A Node of the diagram, by the start of its accessible name. */
const node = (page: Page, name: string) =>
  page
    .getByRole('group', { name: 'Diagram of your month' })
    .getByRole('button', { name: startsWith(name) });

const startsWith = (text: string) => new RegExp(`^${text.replace(/[$.()]/g, '\\$&')}`);

const sheet = (page: Page) => page.getByRole('dialog');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** A row of "Your numbers", by the start of its text. */
const row = (page: Page, text: string) => page.getByRole('button', { name: startsWith(text) });
const field = (page: Page, name: string) => sheet(page).getByRole('textbox', { name });
const choose = (page: Page, name: string) =>
  sheet(page).getByRole('radio', { name, exact: true }).check();

async function save(page: Page, name = 'Save') {
  await sheet(page).getByRole('button', { name, exact: true }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(page.getByRole('status')).toHaveText('Saved on this device.');
}

async function goToNumbers(page: Page) {
  await page.getByRole('link', { name: 'Your numbers' }).click();
  await expect(page).toHaveURL('/numbers');
  await expect(page.getByRole('heading', { name: 'Your numbers' })).toBeVisible();
}

/** Adds the mortgage of AC-12, whose payment is already in Housing. */
async function addMortgage(page: Page) {
  await button(page, 'Add debt').click();
  await sheet(page).getByLabel('Type').selectOption('Mortgage');
  await field(page, 'Balance in December 2026').fill('200,000');
  await field(page, 'APR').fill('6');
  await choose(page, 'Months left');
  await field(page, 'Number of months').fill('360');
  await choose(page, 'Yes, in Housing ($1,500.50)');
  await expect(sheet(page).getByText('Housing changes from $1,500.50 to $301.40.')).toBeVisible();
  await save(page);
}

test('adds a mortgage that was part of housing, and the home it paid for', async ({ page }) => {
  await goToNumbers(page);
  await expect(page.getByText('Balances from December 2026')).toBeVisible();
  await expect(page.getByText('No debts yet.')).toBeVisible();
  await addMortgage(page);
  await expect(row(page, 'Mortgage Mortgage · 6% APR $200,000.00')).toBeVisible();
  await expect(row(page, 'Housing Housing $301.40')).toBeVisible();

  await button(page, 'Add asset').click();
  await field(page, 'Name').fill('Home');
  await field(page, 'Market value in December 2026').fill('325,000');
  await sheet(page).getByLabel('Linked debt').selectOption('Mortgage ($200,000.00)');
  await expect(sheet(page).getByText('Equity $125,000.00')).toBeVisible();
  await save(page);
  await expect(row(page, 'Home Equity $125,000.00 $325,000.00')).toBeVisible();

  await page.getByRole('link', { name: 'See your month' }).click();
  await expect(node(page, 'Housing, $301.40')).toBeVisible();
  await expect(node(page, 'Mortgage, $1,199.10')).toBeVisible();
  // Nothing is counted twice, so what is left stays the same.
  await expect(node(page, 'Unallocated, $2,698.67')).toBeVisible();
});

test('updates every balance three months later', async ({ page }) => {
  await goToNumbers(page);
  await addMortgage(page);
  await expect(button(page, 'Update balances')).toHaveCount(0);

  await page.clock.setFixedTime(MARCH);
  await page.goto('/');
  await expect(page.getByText('Your balances are from December 2026.')).toBeVisible();
  await goToNumbers(page);
  await button(page, 'Update balances').click();
  await expect(field(page, 'Mortgage')).toHaveValue('199399.70');
  await expect(sheet(page).getByText(/^Estimated after 3 payments\./)).toBeVisible();
  await save(page, 'Save as March 2027');

  await expect(page.getByText('Balances from March 2027')).toBeVisible();
  await expect(button(page, 'Update balances')).toHaveCount(0);
  await row(page, 'Mortgage Mortgage · 6% APR $199,399.70').click();
  await expect(field(page, 'Number of months')).toHaveValue('357');
  await expect(field(page, 'Balance in March 2027')).toHaveValue('199399.70');
});

test('adds an earner with a 401(k), then removes the earner and keeps the account', async ({
  page,
}) => {
  await node(page, 'Gross pay').click();
  await button(page, 'Add earner').click();
  await expect(sheet(page)).toHaveAccessibleName('Add earner');
  await expect(sheet(page).getByText(/changes your filing status from Single\.$/)).toBeVisible();
  await field(page, 'Name').fill('Sam');
  await field(page, 'Gross monthly pay').fill('3,000');
  await field(page, 'Benefit premiums a month').fill('0');
  await save(page);
  await expect(node(page, 'Take-home pay, $6,791.33')).toBeVisible();
  await expect(node(page, 'Unallocated, $5,290.83')).toBeVisible();

  await goToNumbers(page);
  await button(page, 'Add account').click();
  await sheet(page).getByLabel('Type').selectOption('401(k)');
  await choose(page, 'Sam');
  await field(page, 'Balance in December 2026').fill('0');
  await field(page, 'Monthly contribution').fill('300');
  await choose(page, 'Mostly stocks');
  await choose(page, 'My employer adds money');
  await field(page, 'Tier 1 match rate').fill('50');
  await field(page, 'Tier 1 share of pay').fill('6');
  await save(page);

  await row(page, 'Sam Gross pay').click();
  await button(page, 'Remove').click();
  await expect(sheet(page)).toHaveAccessibleName('Remove Sam?');
  await button(page, 'Remove').click();
  await expect(sheet(page).getByText('Choose one.')).toBeVisible();
  await choose(page, 'Move 401(k) to You');
  await save(page, 'Remove');
  await expect(row(page, 'Sam')).toHaveCount(0);
  await expect(row(page, '401(k) 401(k) · $300.00 a month')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your numbers' })).toBeFocused();

  await page.getByRole('link', { name: 'See your month' }).click();
  // 50% of $300.00, which is 6% of the $5,000.00 that funds it now.
  await expect(node(page, 'Employer match, $150.00')).toBeVisible();
});

async function expectNoSidewaysScroll(page: Page) {
  // As text, because these test files have no DOM types.
  const overflow = await page.evaluate<number>(
    `Math.max(...[document.documentElement, ...document.querySelectorAll('dialog')].map(
      (element) => element.scrollWidth - element.clientWidth))`,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Every row, button, link, field and choice in `area` is at least 44px tall (AC-28). */
async function expectTouchAreas(area: Locator, atLeast: number) {
  const controls = await area
    .locator('button, a, select, input:not([type="radio"]), label:has(input)')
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
  await goToNumbers(page);
  await addMortgage(page);
  await page.clock.setFixedTime(MARCH);
  await page.reload();
  await expect(button(page, 'Update balances')).toBeVisible();

  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 667 });
    // The link, "Update balances", 3 rows and 6 Add buttons.
    await expectTouchAreas(page.getByRole('main'), 11);
    await expectNoSidewaysScroll(page);

    // The longest form, with everything it can show.
    await button(page, 'Add account').click();
    await sheet(page).getByLabel('Type').selectOption('401(k)');
    await choose(page, 'Enter percentages');
    await choose(page, 'My employer adds money');
    await button(page, 'Add another tier').click();
    // Close, "Update balances", 4 fields, 5 + 2 choices, 3 percentages, 2 tiers with 2 fields and
    // a Remove button each, "Add another tier" and Save.
    await expectTouchAreas(sheet(page), 24);
    await expectNoSidewaysScroll(page);
    await button(page, 'Close').click();
    await button(page, 'Discard').click();
    await expect(sheet(page)).toBeHidden();

    await button(page, 'Update balances').click();
    await expectTouchAreas(sheet(page), 3);
    await expectNoSidewaysScroll(page);
    await button(page, 'Close').click();
  }
});

test('asks before unsaved changes are dropped, and gives the focus back', async ({ page }) => {
  await goToNumbers(page);
  const addExpense = button(page, 'Add expense');
  const heading = page.getByRole('heading', { name: 'Your numbers' });

  // Without a change, Escape closes the form.
  await addExpense.focus();
  await page.keyboard.press('Enter');
  await expect(sheet(page)).toHaveAccessibleName('Add expense');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await expect(addExpense).toBeFocused();

  // With one, it asks. A second Escape doesn't answer the question.
  await page.keyboard.press('Enter');
  await field(page, 'Name').fill('Gym');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveAccessibleName('Discard your changes?');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveAccessibleName('Discard your changes?');
  await button(page, 'Keep editing').click();
  await expect(field(page, 'Name')).toHaveValue('Gym');

  // After adding, the focus is back on the Add button.
  await sheet(page).getByLabel('Category').selectOption('Subscriptions');
  await field(page, 'Monthly amount').fill('30');
  await save(page);
  await expect(row(page, 'Gym Subscriptions $30.00 a month')).toBeVisible();
  await expect(addExpense).toBeFocused();

  // After removing, the row is gone, so it goes to the heading.
  await row(page, 'Gym').focus();
  await page.keyboard.press('Enter');
  await button(page, 'Remove').click();
  await expect(sheet(page)).toHaveAccessibleName('Remove Gym?');
  await expect(button(page, 'Keep')).toBeFocused();
  await save(page, 'Remove');
  await expect(row(page, 'Gym')).toHaveCount(0);
  await expect(heading).toBeFocused();
});
