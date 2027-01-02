import { expect, test, type Locator, type Page } from '@playwright/test';

/** The journey of spec 008: from a Debt's Node to "Try changes". */

const DECEMBER = new Date('2026-12-15T12:00:00');

/** Requests to another origin. There must be none (AC-31). */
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
  await expect(page.getByRole('link', { name: 'Try changes' })).toBeVisible();
}

const sheet = (page: Page) => page.getByRole('dialog');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => page.getByRole('textbox', { name });
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
const choose = (page: Page, name: string) =>
  sheet(page).getByRole('radio', { name, exact: true }).check();
const netWorth = (page: Page) => page.getByRole('region', { name: 'Net worth' });

async function save(page: Page) {
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet(page)).toBeHidden();
}

/** Adds the mortgage of spec 006, AC-12, whose payment is already in Housing. */
async function addMortgage(page: Page) {
  await link(page, 'Your numbers').click();
  await button(page, 'Add debt').click();
  await sheet(page).getByLabel('Type').selectOption('Mortgage');
  await field(page, 'Balance in December 2026').fill('200,000');
  await field(page, 'APR').fill('6');
  await choose(page, 'Months left');
  await field(page, 'Number of months').fill('360');
  await choose(page, 'Yes, in Housing ($1,500.50)');
  await save(page);
  await link(page, 'See your month').click();
}

/** From the Sankey to the mortgage's "What this debt costs". */
async function openDebtCosts(page: Page) {
  await page
    .getByRole('group', { name: 'Diagram of your month' })
    .getByRole('button', { name: /^Mortgage/ })
    .click();
  await link(page, 'What this debt costs').click();
  await expect(page).toHaveURL(/\/debt\//);
}

async function addExtraPayment(page: Page) {
  await field(page, 'Extra a month').fill('200');
  await button(page, 'Add to my scenario').click();
  await expect(page).toHaveURL('/scenario');
}

async function enterBirthYear(page: Page) {
  await field(page, 'Birth year').fill('1986');
  await button(page, 'Show my future').click();
}

/** Fills in the form of a new 401(k), and tries to save it. */
async function add401k(page: Page, contribution: string) {
  await button(page, 'Add an account').click();
  await sheet(page).getByLabel('Type').selectOption('401(k)');
  await field(page, 'Name').fill('401(k)');
  await field(page, 'Monthly contribution').fill(contribution);
  await choose(page, 'Mostly stocks');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
}

async function setGrossPay(page: Page, amount: string) {
  await link(page, 'Your numbers').click();
  await page.getByRole('button', { name: /^You Gross pay/ }).click();
  await field(page, 'Gross monthly pay').fill(amount);
  await save(page);
  await link(page, 'Try changes').click();
  await expect(page).toHaveURL('/scenario');
}

const comparisonHeading = (page: Page) =>
  page.getByRole('heading', { name: 'Compared with changing nothing' });

test('tries changes, from a Debt to the Comparison', async ({ page }) => {
  await addMortgage(page);
  await openDebtCosts(page);
  const costs = page.getByRole('table', { name: 'What this debt costs' });
  await expect(costs).toContainText('November 2056');
  await expect(
    page.getByText('Of the first payment of $1,199.10, an estimated $1,000.00 is interest.'),
  ).toBeVisible();
  await field(page, 'Extra a month').fill('200');
  await expect(costs).toContainText('November 2047');
  await expect(costs).toContainText('$122,292');

  await addExtraPayment(page);
  await enterBirthYear(page);
  // The real worker.
  await expect(netWorth(page).getByText('By the end of 2053, the year you turn 67')).toBeVisible();
  await expect(page.getByText('9 years sooner')).toBeVisible();
  await expect(
    netWorth(page).getByRole('list', { name: /^Difference in net worth/ }),
  ).toContainText(/Pessimistic.*\$[\d,]+.*Median.*\$[\d,]+.*Optimistic.*\$[\d,]+/);

  await button(page, 'Change an expense').click();
  await field(page, 'New monthly amount').fill('250');
  await save(page);
  await expect(page.getByRole('button', { name: /^Housing \$301\.40 → \$250\.00/ })).toBeVisible();

  // Gross pay is $5,000.00.
  await add401k(page, '6,000');
  await expect(sheet(page).getByText(/^That is more than gross pay allows/)).toBeVisible();
  await field(page, 'Monthly contribution').fill('500');
  await save(page);
  await expect(page.getByRole('button', { name: /^401\(k\)/ })).toBeVisible();
  await expect(comparisonHeading(page)).toBeVisible();

  await setGrossPay(page, '400');
  await expect(page.getByText(/^From December 2026, contributions before tax/)).toBeVisible();
  await expect(comparisonHeading(page)).toHaveCount(0);

  await setGrossPay(page, '5,000');
  await expect(netWorth(page)).toBeVisible();
});

async function expectNoSidewaysScroll(page: Page) {
  // As text, because these test files have no DOM types.
  const overflow = await page.evaluate<number>(
    `Math.max(...[document.documentElement, ...document.querySelectorAll('dialog')].map(
      (element) => element.scrollWidth - element.clientWidth))`,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Every link, button, field and choice in `area` is at least 44px tall (AC-32). */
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

/** Nominal amounts are the longer ones. Opens every table, checks, and puts both back. */
async function expectNominalTablesToFit(page: Page) {
  await page.getByRole('radio', { name: 'Nominal' }).check();
  const tables = page.getByText('Show as a table');
  await expect(tables.first()).toBeVisible();
  for (const table of await tables.all()) {
    await table.click();
  }
  await expectNoSidewaysScroll(page);
  for (const table of await tables.all()) {
    await table.click();
  }
  await page.getByRole('radio', { name: "Today's dollars" }).check();
}

/** Opens one form, checks it, and closes it unchanged. */
async function expectFormToFit(page: Page, opener: Locator, atLeast: number) {
  await opener.click();
  await expect(sheet(page)).toBeVisible();
  await expectTouchAreas(sheet(page), atLeast);
  await expectNoSidewaysScroll(page);
  await sheet(page).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(sheet(page)).toBeHidden();
}

test('fits small phones, with touch areas of at least 44px', async ({ page }) => {
  await addMortgage(page);
  await openDebtCosts(page);
  const debtUrl = page.url();
  await addExtraPayment(page);
  await enterBirthYear(page);
  await add401k(page, '500');
  await expect(sheet(page)).toBeHidden();

  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 667 });
    await page.goto('/scenario');
    await expect(netWorth(page)).toBeVisible();
    // 3 links, 2 rows, 5 buttons, 2 views, the Debt, 1 table and "Change" at the least.
    await expectTouchAreas(page.getByRole('main'), 15);
    await expectNoSidewaysScroll(page);
    await expectNominalTablesToFit(page);

    await expectFormToFit(page, button(page, 'Pay extra on a debt'), 5);
    await expectFormToFit(page, button(page, 'Change an expense'), 4);
    await expectFormToFit(page, button(page, 'Change a contribution'), 4);
    await expectFormToFit(page, button(page, 'Add an account'), 5);
    await expectFormToFit(page, page.getByRole('button', { name: /^Mortgage \$200\.00 extra/ }), 4);
    await expectFormToFit(page, button(page, 'Remove all changes'), 2);

    await page.goto(debtUrl);
    await expect(field(page, 'Extra a month')).toBeVisible();
    // 2 links, 2 views, the field, 1 table and the button.
    await expectTouchAreas(page.getByRole('main'), 7);
    await expectNoSidewaysScroll(page);
    await expectNominalTablesToFit(page);
  }
});
