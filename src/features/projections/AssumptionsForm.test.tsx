import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { AssumptionsForm } from '@/features/projections/AssumptionsForm';
import { sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

const account = (n: number, type: 'savings' | 'brokerage' | 'ira', name: string) => ({
  id: testId(n),
  name,
  type,
  balance: 0,
  monthlyContribution: 0,
  allocation: { stocksBps: 0, bondsBps: 0, cashBps: 10_000 },
});

const profile: FinancialProfile = FinancialProfileSchema.parse({
  ...sampleProfile,
  accounts: [
    account(60, 'ira', 'Old IRA'),
    account(61, 'brokerage', 'Brokerage'),
    account(62, 'savings', 'Rainy day'),
  ],
  scenarios: [],
});

beforeEach(async () => {
  await db.profiles.clear();
  await profileRepository.save(profile);
});

async function open(of: FinancialProfile = profile) {
  const onClose = vi.fn<() => void>();
  const onSaved = vi.fn<() => void>();
  render(<AssumptionsForm profile={of} onClose={onClose} onSaved={onSaved} />);
  await screen.findByRole('dialog');
  return { onClose, onSaved, user: userEvent.setup() };
}

const field = (name: string) => screen.getByRole('textbox', { name });

async function save(user: ReturnType<typeof userEvent.setup>, onSaved: () => void) {
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => {
    expect(onSaved).toHaveBeenCalled();
  });
}

describe('AssumptionsForm (AC-25, AC-26, EC-20)', () => {
  it('offers "Automatic" and only savings and brokerage Accounts', async () => {
    await open();
    const spare = screen.getByRole('combobox', { name: 'Where spare cash goes' });
    expect(
      within(spare)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Automatic: Rainy day', 'Brokerage', 'Rainy day']);
    expect(spare).toHaveAccessibleDescription(
      'Where should money left over each month go? Only savings and brokerage accounts can be chosen, because others have yearly limits.',
    );
  });

  it('names the simulated pot for "Automatic" without a savings Account', async () => {
    await open(sampleProfile);
    expect(
      screen.getByRole('option', { name: 'Automatic: Cash savings (simulated)' }),
    ).toBeInTheDocument();
  });

  it('keeps a target age that another tab changed, when only inflation changes', async () => {
    const { user, onSaved } = await open();
    await profileRepository.update(() => ({
      ...profile,
      assumptions: { ...profile.assumptions, targetAge: 60 },
    }));
    await user.clear(field('Inflation'));
    await user.type(field('Inflation'), '4');
    await save(user, onSaved);
    const stored = await profileRepository.load();
    expect(stored?.assumptions).toMatchObject({ targetAge: 60, inflationBps: 400 });
    expect(stored?.assumptions).not.toHaveProperty('contributionGrowthBps');
    expect(stored?.assumptions).not.toHaveProperty('spareCashAccountId');
  });

  it('stores a chosen Account and a ContributionGrowth of its own', async () => {
    const { user, onSaved } = await open();
    await user.selectOptions(screen.getByRole('combobox'), 'Brokerage');
    expect(screen.queryByRole('textbox', { name: 'Yearly growth' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Set a percentage' }));
    await user.type(field('Yearly growth'), '5');
    await save(user, onSaved);
    expect((await profileRepository.load())?.assumptions).toMatchObject({
      contributionGrowthBps: 500,
      spareCashAccountId: testId(61),
    });
  });

  it('asks before changes are dropped', async () => {
    const { user, onClose } = await open();
    await user.type(field('Target age'), '0');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('heading', { name: 'Discard your changes?' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('closes at once without changes', async () => {
    const { user, onClose } = await open();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });
});
