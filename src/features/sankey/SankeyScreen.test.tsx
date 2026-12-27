import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { db, PROFILE_KEY } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { cents } from '@/engine/money';
import { choice, fill, select, tapSave } from '@/features/items/__fixtures__/openSheets';
import { useItemsStore } from '@/features/items/itemsStore';
import { goldenProfile } from '@/features/sankey/__fixtures__/goldenGraph';
import { SankeyScreen } from '@/features/sankey/SankeyScreen';
import { useSankeyStore } from '@/features/sankey/sankeyStore';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';
import type { FinancialProfile } from '@/schemas/profile';

beforeEach(async () => {
  await db.profiles.clear();
  useSankeyStore.setState(useSankeyStore.getInitialState());
  useItemsStore.setState(useItemsStore.getInitialState());
});

function renderScreen() {
  return render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<SankeyScreen />} />
        <Route path="/start" element={<p>The start form</p>} />
        <Route path="/numbers" element={<p>Every item</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Saves the profile, opens the screen and waits for it. */
async function openWith(profile: FinancialProfile) {
  await profileRepository.save(profile);
  renderScreen();
  await screen.findByRole('heading', { name: 'Your money each month' });
}

const diagram = () => screen.getByRole('group', { name: 'Diagram of your month' });
const nodeButton = (name: RegExp) => within(diagram()).getByRole('button', { name });

const NOTE =
  'State tax is set to 0%. Most states tax pay, so your real take-home pay could be lower.';

describe('SankeyScreen', () => {
  it('shows the diagram, the estimate behind it and the list (AC-16, AC-18)', async () => {
    await openWith(sampleProfile);
    expect(within(diagram()).getAllByRole('button')).toHaveLength(17);
    expect(
      screen.getByText('Estimated with 2026 tax rules · Single · 0% state tax'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change' })).toHaveClass('min-h-11');
    expect(screen.getByText('All amounts as a list')).toBeInTheDocument();
    expect(screen.queryByText(/more goes out than comes in/)).toBeNull();
  });

  it('notes a state rate of 0%, unless the user set their own state tax (AC-16)', async () => {
    const { assumptions } = sampleProfile;
    await openWith(sampleProfile);
    expect(screen.getByText(NOTE)).toBeInTheDocument();

    await act(() =>
      profileRepository.save({
        ...sampleProfile,
        assumptions: { ...assumptions, stateTaxRateBps: 525 },
      }),
    );
    expect(await screen.findByText(/· 5.25% state tax$/)).toBeInTheDocument();
    expect(screen.queryByText(NOTE)).toBeNull();

    await act(() =>
      profileRepository.save({
        ...sampleProfile,
        assumptions: { ...assumptions, taxOverrides: { state: cents(0) } },
      }),
    );
    expect(
      await screen.findByText('Estimated with 2026 tax rules · Single · your own state tax'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/% state tax/)).toBeNull();
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('shows a Shortfall in words and in the diagram (AC-17)', async () => {
    await openWith(goldenProfile('F2'));
    expect(
      screen.getByText('An estimated $550.83 a month more goes out than comes in.'),
    ).toBeInTheDocument();
    expect(nodeButton(/^Shortfall, \$550\.83 a month$/)).toBeInTheDocument();
    expect(within(diagram()).queryByRole('button', { name: /^Unallocated/ })).toBeNull();
  });

  it('draws neither Shortfall nor Unallocated when everything adds up (EC-3)', async () => {
    await openWith(goldenProfile('F9'));
    expect(
      within(diagram()).queryByRole('button', { name: /^(Unallocated|Shortfall)/ }),
    ).toBeNull();
    expect(screen.queryByText(/more goes out than comes in/)).toBeNull();
  });

  it('asks for gross pay when there is nothing to draw (EC-1)', async () => {
    const user = userEvent.setup();
    await openWith(goldenProfile('F8'));
    expect(
      screen.getByText('Add your gross pay to see where your money goes.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Diagram of your month' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Add gross pay' }));
    expect(screen.getByRole('dialog', { name: 'Gross pay' })).toBeInTheDocument();
  });

  it('opens the sheet of a tapped Node, and closes it again (AC-19)', async () => {
    const user = userEvent.setup();
    await openWith(sampleProfile);
    await user.click(nodeButton(/^Credit card/));
    const sheet = screen.getByRole('dialog', { name: 'Credit card' });
    await user.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes the sheet when its item is removed in another tab (EC-14)', async () => {
    const user = userEvent.setup();
    await openWith(sampleProfile);
    await user.click(nodeButton(/^Credit card/));
    const withoutCard = {
      ...sampleProfile,
      debts: sampleProfile.debts.filter(({ id }) => id !== sampleIds.creditCard),
    };
    await act(() => profileRepository.save(withoutCard));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    // The sheet doesn't jump open when the item comes back, for example from a backup.
    await act(() => profileRepository.save(sampleProfile));
    await waitFor(() => {
      expect(nodeButton(/^Credit card/)).toBeInTheDocument();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  describe('editing an amount', () => {
    async function editHousing(amount: string) {
      const user = userEvent.setup();
      await user.click(nodeButton(/^Housing/));
      const field = screen.getByLabelText('Property tax and insurance');
      await user.clear(field);
      await user.type(field, amount);
      return user;
    }

    it('saves it, closes the sheet, says so and updates the diagram (AC-21)', async () => {
      await openWith(sampleProfile);
      const user = await editHousing('600');
      const status = screen.getByRole('status');
      expect(status).toBeEmptyDOMElement();
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => {
        expect(status).toHaveTextContent('Saved on this device.');
      });
      expect(screen.queryByRole('dialog')).toBeNull();
      await waitFor(() => {
        expect(nodeButton(/^Housing, \$600\.00 a month$/)).toHaveFocus();
      });
      expect(nodeButton(/^Unallocated, \$3,134\.03 a month$/)).toBeInTheDocument();

      // The message is gone as soon as the next sheet opens, so it can be announced again.
      await user.click(nodeButton(/^Dining/));
      expect(status).toBeEmptyDOMElement();
    });

    it('drops the changes when the sheet is closed without saving (EC-19)', async () => {
      await openWith(sampleProfile);
      const user = await editHousing('600');
      await user.click(screen.getByRole('button', { name: 'Close' }));
      await user.click(nodeButton(/^Housing, \$500\.00/));
      expect(screen.getByLabelText('Property tax and insurance')).toHaveValue('500.00');
      await expect(profileRepository.load()).resolves.toEqual(sampleProfile);
    });

    it('moves the focus to the heading when the Node is no longer drawn (EC-15)', async () => {
      await openWith(sampleProfile);
      const user = await editHousing('0');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'Your money each month' })).toHaveFocus();
      });
      expect(within(diagram()).queryByRole('button', { name: /^Housing/ })).toBeNull();
    });
  });

  describe('the item forms (spec 006, AC-25)', () => {
    it('"Edit details" replaces the Node sheet, saves and updates the diagram', async () => {
      const user = userEvent.setup();
      await openWith(sampleProfile);
      await user.click(nodeButton(/^Credit card, \$150\.00/));
      await user.click(screen.getByRole('button', { name: 'Edit details' }));
      // One dialog: the Node sheet is gone.
      expect(screen.getByRole('dialog')).toHaveAccessibleName('Edit Credit card');
      await user.click(choice('Fixed amount'));
      await fill(user, 'Amount a month', '300');
      await tapSave(user);

      await waitFor(() => {
        expect(nodeButton(/^Credit card, \$300\.00 a month$/)).toHaveFocus();
      });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByRole('status')).toHaveTextContent('Saved on this device.');
    });

    it('gives the focus back to the Node when the form is closed', async () => {
      const user = userEvent.setup();
      await openWith(sampleProfile);
      await user.click(nodeButton(/^Credit card/));
      await user.click(screen.getByRole('button', { name: 'Edit details' }));
      await user.click(screen.getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(nodeButton(/^Credit card/)).toHaveFocus();
    });

    it('"Add expense" starts with the category of the Node', async () => {
      const user = userEvent.setup();
      await openWith(sampleProfile);
      await user.click(nodeButton(/^Groceries, \$600\.00/));
      await user.click(screen.getByRole('button', { name: 'Add expense' }));
      expect(select('Category')).toHaveDisplayValue('Groceries');
      await fill(user, 'Monthly amount', '50');
      await tapSave(user);
      expect(
        await within(diagram()).findByRole('button', { name: /^Groceries, \$650\.00 a month$/ }),
      ).toBeInTheDocument();
    });

    it('moves the focus to the heading when the item was removed (EC-27)', async () => {
      const user = userEvent.setup();
      await openWith(sampleProfile);
      await user.click(nodeButton(/^Credit card/));
      await user.click(screen.getByRole('button', { name: 'Edit details' }));
      await user.click(screen.getByRole('button', { name: 'Remove' }));
      await user.click(screen.getByRole('button', { name: 'Remove' }));
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'Your money each month' })).toHaveFocus();
      });
      expect(within(diagram()).queryByRole('button', { name: /^Credit card/ })).toBeNull();
    });

    it('links Unallocated to "Your numbers"', async () => {
      const user = userEvent.setup();
      await openWith(sampleProfile);
      await user.click(nodeButton(/^Unallocated/));
      const sheet = screen.getByRole('dialog', { name: 'Unallocated' });
      await user.click(within(sheet).getByRole('link', { name: 'Your numbers' }));
      expect(screen.getByText('Every item')).toBeInTheDocument();
    });
  });

  it('edits the tax settings from the estimate line (AC-16, AC-22)', async () => {
    const user = userEvent.setup();
    await openWith(sampleProfile);
    await user.click(screen.getByRole('button', { name: 'Change' }));
    const sheet = screen.getByRole('dialog', { name: 'Tax settings' });
    expect(within(sheet).queryByLabelText('Your own monthly amount')).toBeNull();
    const rate = within(sheet).getByLabelText('State tax rate');
    await user.clear(rate);
    await user.type(rate, '5.25');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/· 5.25% state tax$/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(nodeButton(/^State tax/)).toBeInTheDocument();
  });

  it('forgets the selection when the user leaves the screen', async () => {
    const user = userEvent.setup();
    await profileRepository.save(sampleProfile);
    const { unmount } = renderScreen();
    await user.click(await screen.findByRole('button', { name: /^Dining,/ }));
    expect(useSankeyStore.getState().selected).toBe('expense:dining');
    unmount();
    expect(useSankeyStore.getState().selected).toBeNull();
  });

  it('says so when the stored data cannot be read (EC-9)', async () => {
    await db.profiles.put({ startMonth: 'December' }, PROFILE_KEY);
    renderScreen();
    expect(
      await screen.findByText(
        "The numbers saved on this device can't be read. Nothing was changed or deleted.",
      ),
    ).toBeInTheDocument();
  });

  it('says so when an amount is too large, with a way back (EC-8)', async () => {
    const user = userEvent.setup();
    const earners = sampleProfile.earners.map((earner) => ({
      ...earner,
      grossMonthlyIncome: cents(Number.MAX_SAFE_INTEGER),
    }));
    await profileRepository.save({ ...sampleProfile, earners });
    renderScreen();
    expect(await screen.findByText('That amount is too large to estimate.')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Change income and housing' }));
    expect(screen.getByText('The start form')).toBeInTheDocument();
  });

  it('goes to the start form when nothing is saved (AC-13)', async () => {
    renderScreen();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(await screen.findByText('The start form')).toBeInTheDocument();
  });
});
