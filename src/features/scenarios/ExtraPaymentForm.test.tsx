import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  choice,
  field,
  fill,
  select,
  storedProfile,
  tapSave,
} from '@/features/items/__fixtures__/openSheets';
import { savedProfile, storeProfile } from '@/features/scenarios/__fixtures__/renderForm';
import { ExtraPaymentForm } from '@/features/scenarios/ExtraPaymentForm';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import type { Change } from '@/schemas/scenario';

const noChanges = FinancialProfileSchema.parse({ ...sampleProfile, scenarios: [] });

async function show(
  profile: FinancialProfile = noChanges,
  props: { change?: Extract<Change, { kind: 'extra-payment' }>; debtId?: string } = {},
) {
  const calls = await storeProfile(profile);
  render(<ExtraPaymentForm profile={profile} {...props} {...calls} />);
  return { ...calls, user: userEvent.setup() };
}

const changesOf = (profile: FinancialProfile) => profile.scenarios[0]?.changes ?? [];

describe('ExtraPaymentForm (AC-14)', () => {
  it('saves a monthly ExtraPayment from the start', async () => {
    const { user, onSaved } = await show();
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Pay extra on a debt');
    expect(field('Amount')).toHaveAccessibleDescription(
      'It goes to what you owe, on top of the regular payment. The regular payment stays the same.',
    );
    expect(choice('Every month')).toBeChecked();
    expect(choice('From the start (December 2026)')).toBeChecked();
    expect(choice('Until the debt is paid off')).toBeChecked();

    await user.selectOptions(select('Debt'), 'Home loan');
    await fill(user, 'Amount', '200');
    await tapSave(user);

    expect(changesOf(await savedProfile(onSaved))).toMatchObject([
      {
        kind: 'extra-payment',
        debtId: sampleIds.homeLoan,
        extraPayment: { kind: 'recurring', amount: 20_000, fromPeriod: 0 },
      },
    ]);
  });

  it('saves one from a later month with an end', async () => {
    const { user, onSaved } = await show(noChanges, { debtId: sampleIds.creditCard });
    await fill(user, 'Amount', '50');
    await user.click(choice('From a later month'));
    await user.selectOptions(select('First month'), 'March');
    await fill(user, 'First year', '2027');
    await user.click(choice('Until a month'));
    await user.selectOptions(select('Last month'), 'June');
    await fill(user, 'Last year', '2027');
    await tapSave(user);

    expect(changesOf(await savedProfile(onSaved))[0]).toMatchObject({
      debtId: sampleIds.creditCard,
      extraPayment: { kind: 'recurring', amount: 5_000, fromPeriod: 3, untilPeriod: 6 },
    });
  });

  it('saves a one-time one, without asking for an end', async () => {
    const { user, onSaved } = await show(noChanges, { debtId: sampleIds.homeLoan });
    await user.click(choice('One time'));
    expect(screen.queryByRole('radio', { name: 'Until a month' })).toBeNull();
    await fill(user, 'Amount', '5000');
    await user.click(choice('From a later month'));
    await user.selectOptions(select('First month'), 'March');
    await fill(user, 'First year', '2027');
    await tapSave(user);

    expect(changesOf(await savedProfile(onSaved))[0]).toMatchObject({
      extraPayment: { kind: 'lump-sum', amount: 500_000, atPeriod: 3 },
    });
  });

  const stored = sampleProfile.scenarios[0]?.changes[0] as Extract<
    Change,
    { kind: 'extra-payment' }
  >;

  it('edits a Change in place, with the Debt in the title', async () => {
    const { user, onSaved } = await show(sampleProfile, { change: stored });
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Extra payment on Home loan');
    expect(screen.queryByRole('combobox', { name: 'Debt' })).toBeNull();
    expect(field('Amount')).toHaveValue('200.00');
    await fill(user, 'Amount', '300');
    await tapSave(user);

    const changes = changesOf(await savedProfile(onSaved));
    expect(changes).toHaveLength(3);
    expect(changes[0]).toMatchObject({ id: stored.id, extraPayment: { amount: 30_000 } });
  });

  it('removes a Change with one tap (AC-15)', async () => {
    const { user, onSaved } = await show(sampleProfile, { change: stored });
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(changesOf(await savedProfile(onSaved)).map(({ id }) => id)).toEqual([
      sampleIds.expenseChange,
      sampleIds.contributionChange,
    ]);
  });

  it('offers only Debts that are still owed, and fills in the only one (EC-9, AC-30)', async () => {
    const onlyCard = FinancialProfileSchema.parse({
      ...noChanges,
      debts: noChanges.debts.map((debt) =>
        debt.id === sampleIds.homeLoan ? { ...debt, balance: 0 } : debt,
      ),
    });
    await show(onlyCard);
    expect(screen.queryByRole('option', { name: 'Home loan' })).toBeNull();
    expect(select('Debt')).toHaveDisplayValue('Credit card');
  });

  it('asks before it drops what was typed (EC-22)', async () => {
    const { user, onClose } = await show();
    await fill(user, 'Amount', '1');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Discard your changes?');
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(changesOf(await storedProfile())).toEqual([]);
  });
});
