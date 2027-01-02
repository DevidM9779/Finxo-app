import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { cents } from '@/engine/money';
import {
  removeBrowserStorage,
  stubBrowserStorage,
} from '@/features/backup/__fixtures__/browserStorage';
import { OnboardingScreen } from '@/features/onboarding/OnboardingScreen';
import { applyQuickStart } from '@/features/onboarding/quickStartProfile';
import { startMonthOf } from '@/lib/startMonth';
import { sampleProfile } from '@/schemas/__fixtures__/profile';

beforeEach(async () => {
  await db.profiles.clear();
});

/** Opens the form at /start. Saving goes to the Sankey at /, which is a placeholder here. */
function renderForm() {
  render(
    <MemoryRouter initialEntries={['/start']}>
      <Routes>
        <Route path="/start" element={<OnboardingScreen />} />
        <Route path="/" element={<p>The Sankey</p>} />
        <Route path="/backup" element={<p>The backup screen</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Replaces both amounts and saves. */
async function fillAndSave(income: string, housing: string) {
  const user = userEvent.setup();
  const incomeField = await screen.findByLabelText('Gross monthly income');
  const housingField = screen.getByLabelText('Monthly housing');
  await user.clear(incomeField);
  await user.type(incomeField, income);
  await user.clear(housingField);
  await user.type(housingField, housing);
  await user.click(screen.getByRole('button', { name: 'Save' }));
}

describe('OnboardingScreen', () => {
  it('saves the amounts on the device and goes to the Sankey', async () => {
    renderForm();

    await fillAndSave('5,000', '1500.50');

    expect(await screen.findByText('The Sankey')).toBeInTheDocument();
    await expect(profileRepository.load()).resolves.toMatchObject({
      startMonth: startMonthOf(new Date()),
      earners: [{ name: 'You', grossMonthlyIncome: 500_000, benefitPremiums: 0 }],
      otherIncomes: [],
      expenses: [{ name: 'Housing', category: 'housing', monthlyAmount: 150_050 }],
      debts: [],
      accounts: [],
      assets: [],
      scenarios: [],
    });
  });

  it('fills the form from the saved profile', async () => {
    await profileRepository.save(
      applyQuickStart(
        null,
        { grossMonthlyIncome: cents(420_000), monthlyHousingExpense: cents(99_999) },
        { startMonth: '2026-12', newId: () => crypto.randomUUID() },
      ),
    );

    renderForm();

    expect(await screen.findByLabelText('Gross monthly income')).toHaveValue('4200.00');
    expect(screen.getByLabelText('Monthly housing')).toHaveValue('999.99');
  });

  it('shows an error and saves nothing for an invalid amount', async () => {
    renderForm();

    await fillAndSave('12.345', '100');

    const income = screen.getByLabelText('Gross monthly income');
    expect(income).toHaveAttribute('aria-invalid', 'true');
    expect(income).toHaveAccessibleDescription(/enter a dollar amount/i);
    await expect(db.profiles.count()).resolves.toBe(0);
  });

  it('rejects negative amounts', async () => {
    renderForm();

    await fillAndSave('-100', '100');

    expect(await screen.findByText('Amount must be zero or more.')).toBeInTheDocument();
    await expect(db.profiles.count()).resolves.toBe(0);
  });
});

describe('OnboardingScreen on a full profile', () => {
  it('changes only the income and housing (AC-17)', async () => {
    await profileRepository.save(sampleProfile);
    renderForm();
    expect(await screen.findByLabelText('Gross monthly income')).toHaveValue('8000.00');
    expect(screen.getByLabelText('Monthly housing')).toHaveValue('500.00');

    await fillAndSave('9000', '600');

    expect(await screen.findByText('The Sankey')).toBeInTheDocument();
    const { earners, expenses, ...rest } = sampleProfile;
    const [housing, ...otherExpenses] = expenses;
    await expect(profileRepository.load()).resolves.toEqual({
      ...rest,
      earners: [{ ...earners[0], grossMonthlyIncome: 900_000 }],
      expenses: [{ ...housing, monthlyAmount: 60_000 }, ...otherExpenses],
    });
  });

  it('saves nothing when income is below the PreTaxDeductions (EC-23)', async () => {
    await profileRepository.save(sampleProfile);
    renderForm();

    // The 401(k), HSA and benefit premiums take $700 a month.
    await fillAndSave('699.99', '600');

    expect(await screen.findByText('Could not save. Please try again.')).toBeInTheDocument();
    await expect(profileRepository.load()).resolves.toEqual(sampleProfile);
  });

  it('adds a housing Expense when the profile has none (EC-24)', async () => {
    await profileRepository.save({ ...sampleProfile, expenses: [], scenarios: [] });
    renderForm();
    expect(await screen.findByLabelText('Monthly housing')).toHaveValue('0.00');

    await fillAndSave('8000', '600');

    expect(await screen.findByText('The Sankey')).toBeInTheDocument();
    await expect(profileRepository.load()).resolves.toMatchObject({
      expenses: [{ name: 'Housing', category: 'housing', monthlyAmount: 60_000 }],
    });
  });
});

describe('OnboardingScreen: backups (spec 009)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    removeBrowserStorage();
  });

  it('offers a new user to restore a Backup (AC-2)', async () => {
    const user = userEvent.setup();
    renderForm();

    expect(await screen.findByText('Have a backup?')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Restore it' }));

    expect(screen.getByText('The backup screen')).toBeInTheDocument();
  });

  it('does not offer it with a stored profile (AC-2)', async () => {
    await profileRepository.save(sampleProfile);
    renderForm();
    await screen.findByLabelText('Gross monthly income');

    expect(screen.queryByRole('link', { name: 'Restore it' })).toBeNull();
  });

  it('asks the browser to keep the data once, after a save (AC-18)', async () => {
    const storage = stubBrowserStorage();
    renderForm();
    await screen.findByLabelText('Gross monthly income');
    expect(storage.persist).not.toHaveBeenCalled();

    await fillAndSave('5,000', '1500');

    expect(await screen.findByText('The Sankey')).toBeInTheDocument();
    await vi.waitFor(() => {
      expect(storage.persist).toHaveBeenCalledOnce();
    });
  });

  it('goes to the Sankey while the browser is still asking (AC-19)', async () => {
    const storage = stubBrowserStorage();
    storage.persist.mockReturnValue(new Promise<boolean>(() => undefined));
    renderForm();

    await fillAndSave('5,000', '1500');

    expect(await screen.findByText('The Sankey')).toBeInTheDocument();
  });

  it('does not ask after an invalid amount (AC-18)', async () => {
    const storage = stubBrowserStorage();
    renderForm();

    await fillAndSave('abc', '1500');

    expect(screen.queryByText('The Sankey')).toBeNull();
    expect(storage.persisted).not.toHaveBeenCalled();
    expect(storage.persist).not.toHaveBeenCalled();
  });

  it('does not ask after a failed save (AC-18)', async () => {
    const storage = stubBrowserStorage();
    vi.spyOn(profileRepository, 'update').mockRejectedValueOnce(new Error('Quota'));
    renderForm();

    await fillAndSave('5,000', '1500');

    expect(await screen.findByText('Could not save. Please try again.')).toBeInTheDocument();
    expect(storage.persisted).not.toHaveBeenCalled();
    expect(storage.persist).not.toHaveBeenCalled();
  });
});

describe('OnboardingScreen when the stored numbers change elsewhere (spec 009, AC-12)', () => {
  const income = () => screen.getByLabelText('Gross monthly income');
  const housing = () => screen.getByLabelText('Monthly housing');

  /** As a Restore in another tab does. */
  const restoreElsewhere = () => profileRepository.save(sampleProfile);

  async function openWithOtherNumbers() {
    await profileRepository.save({
      ...sampleProfile,
      expenses: [],
      scenarios: [],
      earners: sampleProfile.earners.map((earner) => ({
        ...earner,
        grossMonthlyIncome: cents(900_000),
      })),
    });
    renderForm();
    expect(await screen.findByLabelText('Gross monthly income')).toHaveValue('9000.00');
  }

  it('shows the new numbers', async () => {
    await openWithOtherNumbers();

    await restoreElsewhere();

    await vi.waitFor(() => {
      expect(income()).toHaveValue('8000.00');
    });
    expect(housing()).toHaveValue('500.00');
  });

  it('fills an empty form after a first Restore', async () => {
    renderForm();
    await screen.findByLabelText('Gross monthly income');

    await restoreElsewhere();

    await vi.waitFor(() => {
      expect(income()).toHaveValue('8000.00');
    });
  });

  it('keeps what the user typed', async () => {
    const user = userEvent.setup();
    await openWithOtherNumbers();
    await user.clear(housing());
    await user.type(housing(), '1234');

    await restoreElsewhere();

    await vi.waitFor(() => {
      expect(income()).toHaveValue('8000.00');
    });
    expect(housing()).toHaveValue('1234');
  });
});
