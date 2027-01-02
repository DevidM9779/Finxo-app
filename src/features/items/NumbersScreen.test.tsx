import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { db, PROFILE_KEY } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import {
  fill,
  resetItems,
  select,
  starterProfile,
  storedProfile,
  tapSave,
} from '@/features/items/__fixtures__/openSheets';
import { NumbersScreen } from '@/features/items/NumbersScreen';
import { sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

beforeEach(resetItems);

function renderScreen() {
  render(
    <MemoryRouter initialEntries={['/numbers']}>
      <Routes>
        <Route path="/" element={<p>The Sankey</p>} />
        <Route path="/numbers" element={<NumbersScreen />} />
        <Route path="/start" element={<p>The start form</p>} />
        <Route path="/backup" element={<p>The backup screen</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const heading = () => screen.getByRole('heading', { name: 'Your numbers' });

/** Saves the profile, opens the screen and waits for it. */
async function openWith(profile: FinancialProfile) {
  await profileRepository.save(profile);
  renderScreen();
  await screen.findByRole('heading', { name: 'Your numbers' });
  return userEvent.setup();
}

const section = (name: string) => screen.getByRole('region', { name });
const rowsOf = (name: string) =>
  within(section(name))
    .queryAllByRole('listitem')
    .map((row) => within(row).getByRole('button').textContent.replace(/\s+/g, ' ').trim());
const button = (name: string | RegExp) => screen.getByRole('button', { name });

/** `sampleProfile` with `count` other incomes. */
const withOtherIncomes = (count: number): FinancialProfile =>
  FinancialProfileSchema.parse({
    ...sampleProfile,
    otherIncomes: Array.from({ length: count }, (_, index) => ({
      id: testId(200 + index),
      name: `Income ${String(index + 1)}`,
      monthlyAmount: 100,
    })),
  });

describe('Your numbers (AC-1, AC-2)', () => {
  it('lists every item in its section, in stored order', async () => {
    await openWith(sampleProfile);
    expect(screen.getByText('Balances from December 2026')).toBeInTheDocument();
    expect(screen.getAllByRole('region').map((region) => region.querySelector('h3')?.textContent))
      // The order of the spec.
      .toEqual(['Income', 'Expenses', 'Debts', 'Accounts', 'Assets']);
    expect(rowsOf('Income')).toEqual([
      'You Gross pay $8,000.00 a month',
      'Rental income After tax $400.00 a month',
    ]);
    expect(rowsOf('Expenses')).toEqual([
      'Property tax and insurance Housing $500.00 a month',
      'Groceries Groceries $600.00 a month',
      'Dining out Dining $450.00 a month',
    ]);
    expect(rowsOf('Debts')).toEqual([
      'Home loan Mortgage · 6% APR $200,000.00',
      'Credit card Credit card · 24% APR $5,000.00',
    ]);
    expect(rowsOf('Accounts')).toHaveLength(3);
    expect(rowsOf('Assets')).toEqual(['Home Equity $125,000.00 $325,000.00', 'Car $18,000.00']);
  });

  it('says so when a section is empty', async () => {
    await openWith({ ...starterProfile, expenses: [] });
    for (const line of [
      'No expenses yet.',
      'No debts yet.',
      'No accounts yet.',
      'No assets yet.',
    ]) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
  });

  it.each([
    [/^You /, 'Edit You'],
    [/^Rental income /, 'Edit Rental income'],
    [/^Dining out /, 'Edit Dining out'],
    [/^Home loan /, 'Edit Home loan'],
    [/^HSA /, 'Edit HSA'],
    [/^Car /, 'Edit Car'],
    ['Add earner', 'Add earner'],
    ['Add other income', 'Add other income'],
    ['Add expense', 'Add expense'],
    ['Add debt', 'Add debt'],
    ['Add account', 'Add account'],
    ['Add asset', 'Add asset'],
  ])('%s opens "%s"', async (name, title) => {
    const user = await openWith(sampleProfile);
    await user.click(button(name));
    expect(screen.getByRole('dialog')).toHaveAccessibleName(title);
  });

  it('has a link to the Sankey (AC-3)', async () => {
    const user = await openWith(sampleProfile);
    await user.click(screen.getByRole('link', { name: 'See your month' }));
    expect(screen.getByText('The Sankey')).toBeInTheDocument();
  });
});

describe('a list at its cap (EC-1)', () => {
  it('has no Add button, and says why', async () => {
    await openWith(withOtherIncomes(20));
    expect(screen.queryByRole('button', { name: 'Add other income' })).toBeNull();
    expect(screen.getByText("You've reached the limit of 20 other incomes.")).toBeInTheDocument();
  });

  it('says nothing about two Earners', async () => {
    await openWith(
      FinancialProfileSchema.parse({
        ...sampleProfile,
        earners: [
          ...sampleProfile.earners,
          { id: testId(50), name: 'Sam', grossMonthlyIncome: 300_000, benefitPremiums: 0 },
        ],
        assumptions: { ...sampleProfile.assumptions, filingStatus: 'married-filing-jointly' },
      }),
    );
    expect(screen.queryByRole('button', { name: 'Add earner' })).toBeNull();
    expect(screen.queryByText(/You've reached the limit/)).toBeNull();
  });
});

describe('after a sheet closes (AC-5, EC-27)', () => {
  const status = () => screen.getByRole('status');

  it('shows the new item, says that it is saved, and goes back to the Add button', async () => {
    const user = await openWith(starterProfile);
    await user.click(button('Add expense'));
    await user.selectOptions(select('Category'), 'Groceries');
    await fill(user, 'Monthly amount', '600');
    await tapSave(user);
    await waitFor(() => {
      expect(rowsOf('Expenses')).toEqual([
        'Housing Housing $1,500.50 a month',
        'Groceries Groceries $600.00 a month',
      ]);
    });
    expect(status()).toHaveTextContent('Saved on this device.');
    expect(button('Add expense')).toHaveFocus();

    // Opening the next sheet hides the message, so that it is announced again.
    await user.click(button('Add expense'));
    expect(status()).toBeEmptyDOMElement();
  });

  it('goes to the heading when the Add button is gone', async () => {
    const user = await openWith(withOtherIncomes(19));
    await user.click(button('Add other income'));
    await fill(user, 'Name', 'The last one');
    await fill(user, 'Monthly amount after tax', '1');
    await tapSave(user);
    await screen.findByText("You've reached the limit of 20 other incomes.");
    await waitFor(() => {
      expect(heading()).toHaveFocus();
    });
  });

  it('goes to the heading when the item was removed', async () => {
    const user = await openWith(sampleProfile);
    await user.click(button(/^Credit card /));
    await user.click(button('Remove'));
    await user.click(button('Remove'));
    await waitFor(() => {
      expect(heading()).toHaveFocus();
    });
    expect(rowsOf('Debts')).toHaveLength(1);
    expect((await storedProfile()).debts).toHaveLength(1);
  });

  it('goes back to the row after an edit, and when nothing was changed', async () => {
    const user = await openWith(sampleProfile);
    await user.click(button(/^Car /));
    await fill(user, 'Name', 'Old car');
    await tapSave(user);
    await waitFor(() => {
      expect(button(/^Old car /)).toHaveFocus();
    });
    await user.click(button(/^Home loan /));
    await user.click(button('Close'));
    expect(button(/^Home loan /)).toHaveFocus();
  });
});

describe('without a profile to show (EC-28)', () => {
  it('waits for the first read, then goes to /start when nothing is stored (AC-3)', async () => {
    renderScreen();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(await screen.findByText('The start form')).toBeInTheDocument();
  });

  it('says so when the stored data cannot be read', async () => {
    await db.profiles.put({ startMonth: 'December' }, PROFILE_KEY);
    renderScreen();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "The numbers saved on this device can't be read. Nothing was changed or deleted.",
    );
  });
});

describe('NumbersScreen: the reminder (spec 009, AC-2)', () => {
  it('says that the numbers are only on this device, and leads to /backup', async () => {
    const user = await openWith(sampleProfile);

    expect(screen.getByText('Your numbers are only on this device.')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Keep a backup' }));

    expect(screen.getByText('The backup screen')).toBeInTheDocument();
  });
});
