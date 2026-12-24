import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { db } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { cents } from '@/engine/money';
import { OnboardingScreen } from '@/features/onboarding/OnboardingScreen';
import { applyQuickStart } from '@/features/onboarding/quickStartProfile';
import { startMonthOf } from '@/lib/startMonth';
import { sampleProfile } from '@/schemas/__fixtures__/profile';

beforeEach(async () => {
  await db.profiles.clear();
});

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
  it('saves the amounts on the device and shows what is left after housing', async () => {
    render(<OnboardingScreen />);
    const remainder = await screen.findByRole('region', { name: 'Left after housing' });
    expect(remainder).toHaveTextContent(/save your income and housing/i);

    await fillAndSave('5,000', '1500.50');

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Saved on this device.');
    });
    expect(await within(remainder).findByText('$3,499.50')).toBeInTheDocument();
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

    render(<OnboardingScreen />);

    expect(await screen.findByLabelText('Gross monthly income')).toHaveValue('4200.00');
    expect(screen.getByLabelText('Monthly housing')).toHaveValue('999.99');
    expect(
      within(screen.getByRole('region', { name: 'Left after housing' })).getByText('$3,200.01'),
    ).toBeInTheDocument();
  });

  it('shows an error and saves nothing for an invalid amount', async () => {
    render(<OnboardingScreen />);

    await fillAndSave('12.345', '100');

    const income = screen.getByLabelText('Gross monthly income');
    expect(income).toHaveAttribute('aria-invalid', 'true');
    expect(income).toHaveAccessibleDescription(/enter a dollar amount/i);
    await expect(db.profiles.count()).resolves.toBe(0);
  });

  it('rejects negative amounts', async () => {
    render(<OnboardingScreen />);

    await fillAndSave('-100', '100');

    expect(await screen.findByText('Amount must be zero or more.')).toBeInTheDocument();
    await expect(db.profiles.count()).resolves.toBe(0);
  });

  it('shows a shortfall when housing costs more than income', async () => {
    render(<OnboardingScreen />);

    await fillAndSave('1000', '1250');

    const remainder = screen.getByRole('region', { name: 'Left after housing' });
    expect(await within(remainder).findByText('-$250.00')).toBeInTheDocument();
    expect(remainder).toHaveTextContent(/housing costs more than your gross income/i);
  });
});

describe('OnboardingScreen on a full profile', () => {
  it('changes only the income and housing (AC-17)', async () => {
    await profileRepository.save(sampleProfile);
    render(<OnboardingScreen />);
    expect(await screen.findByLabelText('Gross monthly income')).toHaveValue('8000.00');
    expect(screen.getByLabelText('Monthly housing')).toHaveValue('500.00');

    await fillAndSave('9000', '600');

    expect(await screen.findByText('Saved on this device.')).toBeInTheDocument();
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
    render(<OnboardingScreen />);

    // The 401(k), HSA and benefit premiums take $700 a month.
    await fillAndSave('699.99', '600');

    expect(await screen.findByText('Could not save. Please try again.')).toBeInTheDocument();
    await expect(profileRepository.load()).resolves.toEqual(sampleProfile);
  });

  it('adds a housing Expense when the profile has none (EC-24)', async () => {
    await profileRepository.save({ ...sampleProfile, expenses: [], scenarios: [] });
    render(<OnboardingScreen />);
    expect(await screen.findByLabelText('Monthly housing')).toHaveValue('0.00');

    await fillAndSave('8000', '600');

    expect(await screen.findByText('Saved on this device.')).toBeInTheDocument();
    await expect(profileRepository.load()).resolves.toMatchObject({
      expenses: [{ name: 'Housing', category: 'housing', monthlyAmount: 60_000 }],
    });
  });
});
