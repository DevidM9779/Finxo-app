import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { profileRepository } from '@/db/profileRepository';
import {
  removeAccount,
  removeAsset,
  removeDebt,
  removeEarner,
  removeExpense,
  removeOtherIncome,
} from '@/db/removeFromProfile';
import { cents } from '@/engine/money';
import {
  afterSave,
  choice,
  field,
  fill,
  openSheet,
  resetItems,
  storedProfile,
} from '@/features/items/__fixtures__/openSheets';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

beforeEach(resetItems);

const samId = testId(50);
const couple = (samsPay = 300_000): FinancialProfile =>
  FinancialProfileSchema.parse({
    ...sampleProfile,
    earners: [
      ...sampleProfile.earners,
      { id: samId, name: 'Sam', grossMonthlyIncome: samsPay, benefitPremiums: 0 },
    ],
    assumptions: { ...sampleProfile.assumptions, filingStatus: 'married-filing-jointly' },
  });

const dialog = () => screen.getByRole('dialog');
const button = (name: string) => screen.getByRole('button', { name });
const TAX_NOTE = 'Your own tax amounts stay the same. Check that they still fit.';
const ACCOUNTS_QUESTION = 'Accounts funded from this paycheck';
const REMOVE_ACCOUNTS = 'Remove 401(k) and HSA too';

const homeLoan = { kind: 'edit', list: 'debts', id: sampleIds.homeLoan } as const;
const you = { kind: 'edit', list: 'earners', id: sampleIds.you } as const;

describe('the confirmation (AC-15, AC-16)', () => {
  it('names what else changes, and "Keep" changes nothing', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, homeLoan);
    await fill(user, 'Name', 'House');
    await user.click(button('Remove'));
    expect(dialog()).toHaveAccessibleName('Remove Home loan?');
    expect(screen.getByText('Home stays, without a linked debt.')).toBeInTheDocument();
    expect(screen.getByText('1 change in your scenario is removed too.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(button('Keep')).toHaveFocus();
    expect(await storedProfile()).toEqual(sampleProfile);

    await user.click(button('Keep'));
    expect(dialog()).toHaveAccessibleName('Edit Home loan');
    // What was typed is still there.
    expect(field('Name')).toHaveValue('House');
    expect(button('Remove')).toHaveFocus();
    expect(onSaved).not.toHaveBeenCalled();
    expect(await storedProfile()).toEqual(sampleProfile);
  });

  it.each([
    {
      profile: couple(),
      sheet: { list: 'earners', id: samId },
      name: 'Sam',
      without: removeSam,
    },
    {
      profile: sampleProfile,
      sheet: { list: 'otherIncomes', id: sampleIds.rentalIncome },
      name: 'Rental income',
      without: removeOtherIncome,
    },
    {
      profile: sampleProfile,
      sheet: { list: 'expenses', id: sampleIds.diningOut },
      name: 'Dining out',
      without: removeExpense,
    },
    {
      profile: sampleProfile,
      sheet: { list: 'debts', id: sampleIds.homeLoan },
      name: 'Home loan',
      without: removeDebt,
    },
    {
      profile: sampleProfile,
      sheet: { list: 'accounts', id: sampleIds.hsa },
      name: 'HSA',
      without: removeAccount,
    },
    {
      profile: sampleProfile,
      sheet: { list: 'assets', id: sampleIds.home },
      name: 'Home',
      without: removeAsset,
    },
  ] as const)('"Remove" stores the profile without $name', async (testCase) => {
    const { profile, sheet, name, without } = testCase;
    const { user, onSaved } = await openSheet(profile, { kind: 'edit', ...sheet });
    await user.click(button('Remove'));
    expect(dialog()).toHaveAccessibleName(`Remove ${name}?`);
    await user.click(button('Remove'));
    expect(await afterSave(onSaved)).toEqual(without(profile, sheet.id));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('is not offered while adding', async () => {
    await openSheet(sampleProfile, { kind: 'add', list: 'debts' });
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });
});

describe('removing an Earner (AC-17)', () => {
  it('is not offered for the last one (AC-15)', async () => {
    await openSheet(sampleProfile, you);
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('asks nothing about Accounts when their paycheck funds none', async () => {
    const { user } = await openSheet(couple(), { kind: 'edit', list: 'earners', id: samId });
    await user.click(button('Remove'));
    expect(screen.queryByRole('radio')).toBeNull();
    expect(
      screen.getByText(
        'Your filing status stays Married filing jointly. You can change it in the tax settings.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(TAX_NOTE)).toBeNull();
  });

  it('needs a choice, with nothing selected', async () => {
    const { user, onSaved } = await openSheet(couple(), you);
    await user.click(button('Remove'));
    expect(choice(REMOVE_ACCOUNTS)).not.toBeChecked();
    expect(choice('Move 401(k) and HSA to Sam')).not.toBeChecked();
    expect(choice('Move 401(k) and HSA to Sam')).toHaveAccessibleDescription(
      "Any employer match is then estimated from Sam's pay.",
    );
    await user.click(button('Remove'));
    await waitFor(() => {
      expect(screen.getByRole('group', { name: ACCOUNTS_QUESTION })).toHaveAccessibleDescription(
        'Choose one.',
      );
    });
    expect(onSaved).not.toHaveBeenCalled();
    expect(await storedProfile()).toEqual(couple());
  });

  it('removes their Accounts too', async () => {
    const { user, onSaved } = await openSheet(couple(), you);
    await user.click(button('Remove'));
    await user.click(choice(REMOVE_ACCOUNTS));
    expect(screen.getByText('1 change in your scenario is removed too.')).toBeInTheDocument();
    await user.click(button('Remove'));
    expect(await afterSave(onSaved)).toEqual(removeEarner(couple(), sampleIds.you, 'remove'));
  });

  it('moves their Accounts to the other Earner', async () => {
    const { user, onSaved } = await openSheet(couple(), you);
    await user.click(button('Remove'));
    await user.click(choice('Move 401(k) and HSA to Sam'));
    expect(screen.queryByText(/removed too\.$/)).toBeNull();
    await user.click(button('Remove'));
    expect(await afterSave(onSaved)).toEqual(removeEarner(couple(), sampleIds.you, 'move'));
  });

  it('shows why a move is refused, and stores nothing (EC-8)', async () => {
    // The two contributions are $650.00 a month.
    const { user, onSaved } = await openSheet(couple(64_999), you);
    await user.click(button('Remove'));
    await user.click(choice('Move 401(k) and HSA to Sam'));
    await user.click(button('Remove'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Pre-tax deductions cannot be more than gross pay.',
    );
    expect(onSaved).not.toHaveBeenCalled();
    expect(await storedProfile()).toEqual(couple(64_999));
  });

  it('says "your pay" when the other Earner is called You', async () => {
    const profile = FinancialProfileSchema.parse({
      ...couple(),
      accounts: sampleProfile.accounts.map((account) =>
        account.id === sampleIds.account401k ? { ...account, earnerId: samId } : account,
      ),
    });
    const { user } = await openSheet(profile, { kind: 'edit', list: 'earners', id: samId });
    await user.click(button('Remove'));
    expect(choice('Move 401(k) to You')).toHaveAccessibleDescription(
      'Any employer match is then estimated from your pay.',
    );
  });

  it("says that the user's own tax amounts stay (EC-16)", async () => {
    const profile = couple();
    const taxOverrides = { federal: cents(40_000) };
    const { user } = await openSheet(
      { ...profile, assumptions: { ...profile.assumptions, taxOverrides } },
      { kind: 'edit', list: 'earners', id: samId },
    );
    await user.click(button('Remove'));
    expect(screen.getByText(TAX_NOTE)).toBeInTheDocument();
  });
});

describe('when another tab changes the profile while the question is open', () => {
  const sam = { kind: 'edit', list: 'earners', id: samId } as const;
  /** Sam's paycheck funds the 401(k) now. */
  const linkedToSam: FinancialProfile = FinancialProfileSchema.parse({
    ...couple(),
    accounts: sampleProfile.accounts.map((account) =>
      account.id === sampleIds.account401k ? { ...account, earnerId: samId } : account,
    ),
  });

  it('goes back to the form when this is the last Earner now (AC-15)', async () => {
    const { user } = await openSheet(couple(), sam);
    await user.click(button('Remove'));
    await act(() => profileRepository.save(removeEarner(couple(), sampleIds.you, 'remove')));
    await waitFor(() => {
      expect(dialog()).toHaveAccessibleName('Edit Sam');
    });
    expect(field('Name')).toHaveValue('Sam');
    expect(button('Save')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('asks about an Account that was linked there, with nothing selected (AC-17)', async () => {
    const { user, onSaved } = await openSheet(couple(), sam);
    await user.click(button('Remove'));
    expect(screen.queryByRole('radio')).toBeNull();
    await act(() => profileRepository.save(linkedToSam));
    const removeToo = await screen.findByRole('radio', { name: 'Remove 401(k) too' });
    expect(removeToo).not.toBeChecked();
    expect(choice('Move 401(k) to You')).not.toBeChecked();

    await user.click(button('Remove'));
    expect(await screen.findByText('Choose one.')).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    expect(await storedProfile()).toEqual(linkedToSam);

    await user.click(removeToo);
    await user.click(button('Remove'));
    expect(await afterSave(onSaved)).toEqual(removeEarner(linkedToSam, samId, 'remove'));
  });

  it('removes nothing when Remove is tapped before the question can appear', async () => {
    const { user, onSaved } = await openSheet(couple(), sam);
    await user.click(button('Remove'));
    await act(async () => {
      // The other tab's save is on its way, and this tab doesn't know about it yet.
      const saved = profileRepository.save(linkedToSam);
      button('Remove').click();
      await saved;
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save. Please try again.');
    expect(await screen.findByRole('radio', { name: 'Remove 401(k) too' })).not.toBeChecked();
    expect(onSaved).not.toHaveBeenCalled();
    expect(await storedProfile()).toEqual(linkedToSam);
  });
});

function removeSam(profile: FinancialProfile, id: string) {
  return removeEarner(profile, id, 'remove');
}
