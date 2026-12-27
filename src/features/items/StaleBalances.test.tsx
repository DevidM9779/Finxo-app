import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { profileRepository } from '@/db/profileRepository';
import {
  field,
  fill,
  openSheet,
  resetItems,
  saveAndLoad,
  storedProfile,
} from '@/features/items/__fixtures__/openSheets';
import type { OpenSheet } from '@/features/items/itemsStore';
import { NumbersScreen } from '@/features/items/NumbersScreen';
import { SankeyScreen } from '@/features/sankey/SankeyScreen';
import { useSankeyStore } from '@/features/sankey/sankeyStore';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';

/** Sets the calendar month of the device, for example `setMonth(2027, 3)` for March 2027. */
const setMonth = (year: number, month: number) => {
  vi.setSystemTime(new Date(year, month - 1, 15));
};

beforeEach(async () => {
  // Only the date is fake, so Dexie's timers keep running.
  vi.useFakeTimers({ toFake: ['Date'] });
  setMonth(2027, 3);
  await resetItems();
  useSankeyStore.setState(useSankeyStore.getInitialState());
});
afterEach(() => {
  vi.useRealTimers();
});

const LINE = 'Your balances are from December 2026.';
const NOTE = "Your balances are from December 2026. To enter today's, update them all first.";
const updateButton = () => screen.queryByRole('button', { name: 'Update balances' });
const button = (name: string) => screen.getByRole('button', { name });

describe.each([
  { name: 'Your numbers', Screen: NumbersScreen, heading: 'Your numbers' },
  { name: 'the Sankey', Screen: SankeyScreen, heading: 'Your money each month' },
])('old balances on $name (AC-19)', ({ Screen, heading }) => {
  async function open() {
    await profileRepository.save(sampleProfile);
    render(
      <MemoryRouter>
        <Screen />
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { name: heading });
    return userEvent.setup();
  }

  it('are named in a later month, with a button that updates them', async () => {
    const user = await open();
    expect(screen.getByText(LINE)).toBeInTheDocument();
    await user.click(button('Update balances'));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Update your balances');
    await user.click(button('Save as March 2027'));

    await waitFor(() => {
      expect(screen.queryByText(LINE)).toBeNull();
    });
    expect((await storedProfile()).startMonth).toBe('2027-03');
    expect(screen.getByRole('status')).toHaveTextContent('Saved on this device.');
    // The button is gone, so the focus goes to the heading.
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: heading })).toHaveFocus();
    });
  });

  it.each([
    ['the same month', 2026, 12],
    ['an earlier month (EC-23)', 2026, 11],
    ['a month after 2099 (EC-23)', 2100, 1],
  ])('are not mentioned in %s', async (_, year, month) => {
    setMonth(year, month);
    await open();
    expect(screen.queryByText(LINE)).toBeNull();
    expect(updateButton()).toBeNull();
  });

  it('are mentioned until the end of 2099', async () => {
    setMonth(2099, 12);
    await open();
    expect(updateButton()).not.toBeNull();
  });
});

describe('the note in a form (AC-23)', () => {
  const edit = (list: 'debts' | 'accounts' | 'assets', id: string): OpenSheet => ({
    kind: 'edit',
    list,
    id,
  });

  it.each([
    ['a Debt', edit('debts', sampleIds.creditCard), 'Balance in December 2026'],
    ['an Account', edit('accounts', sampleIds.rothIra), 'Balance in December 2026'],
    ['an Asset', edit('assets', sampleIds.car), 'Market value in December 2026'],
  ])(
    'appears for %s in a later month, and saving keeps the Start month',
    async (_, sheet, label) => {
      const { user, onSaved } = await openSheet(sampleProfile, sheet);
      expect(screen.getByText(NOTE)).toBeInTheDocument();
      await fill(user, label, '1');
      const profile = await saveAndLoad(user, onSaved);
      expect(profile.startMonth).toBe('2026-12');
      expect(profile).not.toEqual(sampleProfile);
    },
  );

  it.each(['debts', 'accounts', 'assets'] as const)(
    'also appears while adding to the %s',
    async (list) => {
      await openSheet(sampleProfile, { kind: 'add', list });
      expect(screen.getByText(NOTE)).toBeInTheDocument();
    },
  );

  it('is missing in the same month', async () => {
    setMonth(2026, 12);
    await openSheet(sampleProfile, edit('debts', sampleIds.creditCard));
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(updateButton()).toBeNull();
  });

  it.each(['earners', 'otherIncomes', 'expenses'] as const)(
    'is missing for the %s, which have no balance',
    async (list) => {
      await openSheet(sampleProfile, { kind: 'add', list });
      expect(updateButton()).toBeNull();
    },
  );

  it('opens the update form at once when nothing was typed', async () => {
    const { user } = await openSheet(sampleProfile, edit('debts', sampleIds.creditCard));
    await user.click(button('Update balances'));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Update your balances');
  });

  it('asks first when something was typed (EC-14)', async () => {
    const { user } = await openSheet(sampleProfile, edit('debts', sampleIds.creditCard));
    await fill(user, 'Name', 'Visa');
    await user.click(button('Update balances'));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Discard your changes?');
    await user.click(button('Keep editing'));
    expect(field('Name')).toHaveValue('Visa');

    // Closing the form afterwards still only closes it.
    await user.click(button('Close'));
    await user.click(button('Keep editing'));
    await user.click(button('Update balances'));
    await user.click(button('Discard'));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Update your balances');
    expect(await storedProfile()).toEqual(sampleProfile);
  });

  it('closes with "Discard" after Close, also when "Update balances" was tapped before', async () => {
    const { user } = await openSheet(sampleProfile, edit('debts', sampleIds.creditCard));
    await fill(user, 'Name', 'Visa');
    await user.click(button('Update balances'));
    await user.click(button('Keep editing'));
    await user.click(button('Close'));
    await user.click(button('Discard'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
