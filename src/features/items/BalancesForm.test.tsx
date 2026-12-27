import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { profileRepository } from '@/db/profileRepository';
import { cents } from '@/engine/money';
import { moveStartMonth } from '@/engine/startMonth/moveStartMonth';
import {
  afterSave,
  field,
  fill,
  openSheet,
  resetItems,
  starterProfile,
  storedProfile,
} from '@/features/items/__fixtures__/openSheets';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import type { FinancialProfile } from '@/schemas/profile';

beforeEach(async () => {
  // Only the date is fake, so Dexie's timers keep running.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 2, 15) });
  await resetItems();
});
afterEach(() => {
  vi.useRealTimers();
});

const MARCH = '2027-03';
const balancesSheet = { kind: 'balances' } as const;
const SAVE = 'Save as March 2027';
const saveButton = () => screen.getByRole('button', { name: SAVE });
const INTRO = 'From December 2026 to March 2027. Pay, expenses and contributions stay the same.';

describe('"Update your balances" (AC-20, AC-21)', () => {
  it('has one field per balance, and marks estimates as estimates', async () => {
    await openSheet(sampleProfile, balancesSheet);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Update your balances');
    expect(screen.getByText(INTRO)).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Debts',
      'Accounts',
      'Assets',
    ]);
    expect(screen.getAllByRole('textbox')).toHaveLength(7);
    expect(field('Home loan')).toHaveValue('199399.70');
    expect(field('Home loan')).toHaveAccessibleDescription(
      'Estimated after 3 payments. Your statement has the exact balance. 357 months left after this update.',
    );
    expect(field('Credit card')).toHaveValue('5000.00');
    expect(field('Credit card')).not.toHaveAccessibleDescription();
    expect(field('401(k)')).toHaveValue('25000.00');
    expect(field('Home')).toHaveValue('325000.00');
  });

  it('stores the new Start month and every balance as shown', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, balancesSheet);
    await fill(user, 'Credit card', '4,200');
    await fill(user, '401(k)', '27000');
    await user.click(saveButton());
    const profile = await afterSave(onSaved);
    const moved = moveStartMonth(sampleProfile, MARCH);
    expect(profile).toEqual({
      ...moved,
      debts: moved.debts.map((debt) =>
        debt.id === sampleIds.creditCard ? { ...debt, balance: 420_000 } : debt,
      ),
      accounts: moved.accounts.map((account) =>
        account.id === sampleIds.account401k ? { ...account, balance: 2_700_000 } : account,
      ),
    });
    expect(profile.startMonth).toBe(MARCH);
    expect(profile.debts[0]).toMatchObject({
      balance: 19_939_970,
      paymentTerms: { remainingTermMonths: 357 },
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows a problem next to its loan, and stores nothing (EC-20)', async () => {
    const [homeLoan, ...others] = sampleProfile.debts;
    if (homeLoan?.form !== 'amortized') {
      throw new Error('The first debt of sampleProfile is a loan');
    }
    const profile: FinancialProfile = {
      ...sampleProfile,
      debts: [{ ...homeLoan, paymentTerms: { kind: 'term', remainingTermMonths: 2 } }, ...others],
    };
    const { user, onSaved } = await openSheet(profile, balancesSheet);
    await fill(user, 'Home loan', '100');
    await user.click(saveButton());
    await waitFor(() => {
      expect(field('Home loan')).toHaveAccessibleDescription(
        /This loan's term has ended\. Enter 0, or change its months left first\.$/,
      );
    });
    expect(onSaved).not.toHaveBeenCalled();
    expect(await storedProfile()).toEqual(profile);
  });

  it('asks before typed balances are dropped (EC-14)', async () => {
    const { user } = await openSheet(sampleProfile, balancesSheet);
    await fill(user, 'Car', '17000');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Discard your changes?');
  });
});

describe('without balances (EC-24)', () => {
  it('can still be saved, so that new balances belong to the current month', async () => {
    const { user, onSaved } = await openSheet(starterProfile, balancesSheet);
    expect(screen.getByText('You have no balances yet.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    await user.click(saveButton());
    expect(await afterSave(onSaved)).toEqual({ ...starterProfile, startMonth: MARCH });
  });
});

describe('when another tab changes the profile in the meantime', () => {
  it('moves the terms and Changes only once (EC-25)', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, balancesSheet);
    await fill(user, 'Car', '17000');
    const moved = moveStartMonth(sampleProfile, MARCH);
    await act(() => profileRepository.save(moved));
    // The form still says what it does to the profile it was opened with.
    expect(screen.getByText(INTRO)).toBeInTheDocument();
    expect(field('Home loan')).toHaveValue('199399.70');
    await user.click(saveButton());
    expect(await afterSave(onSaved)).toEqual({
      ...moved,
      assets: moved.assets.map((asset) =>
        asset.id === sampleIds.car ? { ...asset, marketValue: 1_700_000 } : asset,
      ),
    });
  });

  it('moves an item that was added there, and ignores one that was removed', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, balancesSheet);
    const added = {
      id: testId(80),
      name: 'Auto loan',
      form: 'amortized',
      loanType: 'auto',
      // Golden case M4: 7 payments without interest.
      balance: cents(1_000_000),
      aprBps: 0,
      paymentTerms: { kind: 'term', remainingTermMonths: 7 },
    } as const;
    await act(() =>
      profileRepository.save({
        ...sampleProfile,
        debts: [...sampleProfile.debts, added],
        assets: sampleProfile.assets.slice(0, 1),
      }),
    );
    await user.click(saveButton());
    const { debts, assets } = await afterSave(onSaved);
    expect(debts[2]).toEqual({
      ...added,
      balance: 571_429,
      paymentTerms: { kind: 'term', remainingTermMonths: 4 },
    });
    expect(assets).toEqual(sampleProfile.assets.slice(0, 1));
  });
});

it('says so when a stored loan is too large to estimate (EC-9)', async () => {
  const [homeLoan, ...others] = sampleProfile.debts;
  await openSheet(
    {
      ...sampleProfile,
      debts: homeLoan ? [{ ...homeLoan, balance: cents(Number.MAX_SAFE_INTEGER) }, ...others] : [],
    },
    balancesSheet,
  );
  expect(screen.getByRole('dialog')).toHaveTextContent('That amount is too large to estimate.');
  expect(screen.queryByRole('button', { name: SAVE })).toBeNull();
});
