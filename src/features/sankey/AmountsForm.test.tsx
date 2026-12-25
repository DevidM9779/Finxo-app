import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { cents } from '@/engine/money';
import { graphOf, nodeIn } from '@/features/sankey/__fixtures__/goldenGraph';
import { AmountsForm } from '@/features/sankey/AmountsForm';
import { editableAmounts } from '@/features/sankey/editableAmounts';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import type { FinancialProfile } from '@/schemas/profile';

beforeEach(async () => {
  await db.profiles.clear();
});

const takeaway = {
  id: testId(50),
  name: 'Takeaway',
  category: 'dining' as const,
  monthlyAmount: cents(3_000),
};
const withTakeaway = { ...sampleProfile, expenses: [...sampleProfile.expenses, takeaway] };

const [homeLoan, creditCard] = sampleProfile.debts;
if (homeLoan?.form !== 'amortized' || creditCard?.form !== 'revolving') {
  throw new Error('sampleProfile has a loan and a card');
}
const withPayments: FinancialProfile = {
  ...sampleProfile,
  debts: [
    { ...homeLoan, paymentTerms: { kind: 'payment', monthlyPayment: cents(150_000) } },
    { ...creditCard, paymentPlan: { kind: 'fixed', monthlyPayment: cents(20_000) } },
  ],
};

/** Saves the profile and shows the form of one Node. */
async function openForm(profile: FinancialProfile, nodeId: string) {
  await profileRepository.save(profile);
  const onSaved = vi.fn();
  const fields = editableAmounts(nodeIn(graphOf(profile), nodeId), profile);
  render(<AmountsForm fields={fields} onSaved={onSaved} />);
  return onSaved;
}

async function typeAndSave(label: string, amount: string) {
  const user = userEvent.setup();
  const field = screen.getByLabelText(label);
  await user.clear(field);
  if (amount !== '') {
    await user.type(field, amount);
  }
  await user.click(screen.getByRole('button', { name: 'Save' }));
}

describe('AmountsForm', () => {
  it('starts with the stored amounts and saves a change (AC-21)', async () => {
    const update = vi.spyOn(profileRepository, 'update');
    const onSaved = await openForm(withTakeaway, 'expense:dining');
    expect(screen.getByLabelText('Dining out')).toHaveValue('450.00');
    expect(screen.getByLabelText('Takeaway')).toHaveValue('30.00');

    await typeAndSave('Takeaway', '1,234.50');
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledOnce();
    });
    expect(update).toHaveBeenCalledOnce();
    await expect(profileRepository.load()).resolves.toEqual({
      ...sampleProfile,
      expenses: [...sampleProfile.expenses, { ...takeaway, monthlyAmount: 123_450 }],
    });
    update.mockRestore();
  });

  it('writes only the changed fields, so an edit made elsewhere survives', async () => {
    const onSaved = await openForm(withTakeaway, 'expense:dining');
    // Another tab changes the other field of this form, and an unrelated amount.
    const [property, groceries, diningOut] = withTakeaway.expenses;
    if (!property || !groceries || !diningOut) {
      throw new Error('sampleProfile has three Expenses');
    }
    const elsewhere = [
      { ...property, monthlyAmount: cents(1) },
      groceries,
      { ...diningOut, monthlyAmount: cents(2) },
    ];
    await profileRepository.save({ ...withTakeaway, expenses: [...elsewhere, takeaway] });

    await typeAndSave('Takeaway', '40');
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledOnce();
    });
    await expect(profileRepository.load()).resolves.toMatchObject({
      expenses: [...elsewhere, { ...takeaway, monthlyAmount: 4_000 }],
    });
  });

  it('recreates nothing when the item was removed elsewhere (EC-14)', async () => {
    const onSaved = await openForm(withTakeaway, 'expense:dining');
    await profileRepository.save(sampleProfile);
    await typeAndSave('Takeaway', '40');
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledOnce();
    });
    await expect(profileRepository.load()).resolves.toEqual(sampleProfile);
  });

  it.each([
    ['', 'Enter an amount (it can be 0).'],
    ['12.345', 'Enter a dollar amount like 1,250 or 1250.50.'],
  ])('refuses "%s" at the field', async (typed, message) => {
    const onSaved = await openForm(sampleProfile, 'expense:dining');
    await typeAndSave('Dining out', typed);
    await waitFor(() => {
      expect(screen.getByLabelText('Dining out')).toHaveAccessibleDescription(message);
    });
    expect(onSaved).not.toHaveBeenCalled();
    await expect(profileRepository.load()).resolves.toEqual(sampleProfile);
  });

  it.each([
    {
      why: 'negative',
      profile: sampleProfile,
      nodeId: 'expense:dining',
      label: 'Dining out',
      typed: '-5',
      message: 'Amount must be zero or more.',
    },
    {
      why: 'gross pay below the pre-tax deductions (AC-23)',
      profile: sampleProfile,
      nodeId: 'gross-pay',
      label: 'You',
      typed: '699.99',
      message: 'Pre-tax deductions cannot be more than gross pay.',
    },
    {
      why: 'a loan payment that only covers the interest (EC-17)',
      profile: withPayments,
      nodeId: `debt:${sampleIds.homeLoan}`,
      label: 'Monthly payment',
      typed: '1000',
      message: "This payment doesn't cover the monthly interest.",
    },
    {
      why: 'a fixed card payment of 0 (EC-17)',
      profile: withPayments,
      nodeId: `debt:${sampleIds.creditCard}`,
      label: 'Monthly payment',
      typed: '0',
      message: 'Amount must be more than zero.',
    },
    {
      why: 'an amount the engine cannot handle (EC-8)',
      profile: sampleProfile,
      nodeId: 'gross-pay',
      label: 'You',
      typed: '90000000000000',
      message: 'That amount is too large to estimate.',
    },
  ])('refuses $why and stores nothing', async ({ profile, nodeId, label, typed, message }) => {
    const onSaved = await openForm(profile, nodeId);
    await typeAndSave(label, typed);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText(label)).toHaveValue(typed);
    expect(onSaved).not.toHaveBeenCalled();
    await expect(profileRepository.load()).resolves.toEqual(profile);
  });

  it('asks to try again when saving fails for another reason', async () => {
    const onSaved = await openForm(sampleProfile, 'expense:dining');
    const update = vi.spyOn(profileRepository, 'update').mockRejectedValue(new Error('disk full'));
    await typeAndSave('Dining out', '5');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save. Please try again.');
    expect(onSaved).not.toHaveBeenCalled();
    update.mockRestore();
  });
});
