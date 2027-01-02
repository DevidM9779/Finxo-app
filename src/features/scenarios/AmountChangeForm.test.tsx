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
import { AmountChangeForm } from '@/features/scenarios/AmountChangeForm';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import type { Change } from '@/schemas/scenario';

const noChanges = FinancialProfileSchema.parse({ ...sampleProfile, scenarios: [] });

async function show(
  kind: Exclude<Change['kind'], 'extra-payment'>,
  profile: FinancialProfile = noChanges,
  props: {
    change?: Exclude<Change, { kind: 'extra-payment' }>;
    targetId?: string;
    first?: readonly string[];
  } = {},
) {
  const calls = await storeProfile(profile);
  render(<AmountChangeForm profile={profile} kind={kind} {...props} {...calls} />);
  return { ...calls, user: userEvent.setup() };
}

const changesOf = (profile: FinancialProfile) => profile.scenarios[0]?.changes ?? [];
const tooMuch = /^That is more than gross pay allows:/;

describe('AmountChangeForm for an Expense', () => {
  it('shows the current amount and saves a new one, also 0 (EC-2)', async () => {
    const { user, onSaved } = await show('expense-amount');
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Change an expense');
    await user.selectOptions(select('Expense'), 'Dining out');
    expect(screen.getByText('Now $450.00 a month')).toBeVisible();
    await fill(user, 'New monthly amount', '0');
    await tapSave(user);

    expect(changesOf(await savedProfile(onSaved))).toMatchObject([
      { kind: 'expense-amount', expenseId: sampleIds.diningOut, fromPeriod: 0, monthlyAmount: 0 },
    ]);
  });

  it('offers the first Expenses first, with none chosen (AC-30)', async () => {
    await show('expense-amount', noChanges, { first: [sampleIds.diningOut] });
    const options = screen.getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual([
      'Choose an expense',
      'Dining out',
      'Property tax and insurance',
      'Groceries',
    ]);
    expect(select('Expense')).toHaveDisplayValue('Choose an expense');
  });

  it('refuses a second new amount from the same month (EC-1)', async () => {
    const { user } = await show('expense-amount', sampleProfile, {
      targetId: sampleIds.diningOut,
    });
    await fill(user, 'New monthly amount', '100');
    await user.click(choice('From a later month'));
    await user.selectOptions(select('First month'), 'January');
    await fill(user, 'First year', '2027');
    await tapSave(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Another change already sets this amount from the same month.',
    );
    expect(await storedProfile()).toEqual(sampleProfile);
  });

  it('edits a stored Change, with its item in the title, and removes it', async () => {
    const change = sampleProfile.scenarios[0]?.changes[1] as Exclude<
      Change,
      { kind: 'extra-payment' }
    >;
    const { user, onSaved } = await show('expense-amount', sampleProfile, { change });
    expect(screen.getByRole('dialog')).toHaveAccessibleName('New amount for Dining out');
    expect(field('New monthly amount')).toHaveValue('300.00');
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(changesOf(await savedProfile(onSaved)).map(({ id }) => id)).not.toContain(change.id);
  });
});

describe('AmountChangeForm for a contribution', () => {
  it('shows the current contribution and saves a new one', async () => {
    const { user, onSaved } = await show('contribution-amount');
    await user.selectOptions(select('Account'), '401(k)');
    expect(screen.getByText('Now $500.00 a month')).toBeVisible();
    await fill(user, 'New monthly amount', '650');
    await tapSave(user);

    expect(changesOf(await savedProfile(onSaved))).toMatchObject([
      { kind: 'contribution-amount', monthlyContribution: 65_000 },
    ]);
  });

  it('refuses more than gross pay, with the message at the amount (AC-9)', async () => {
    const { user, onSaved } = await show('contribution-amount', noChanges, {
      targetId: sampleIds.account401k,
    });
    await fill(user, 'New monthly amount', '8000');
    await tapSave(user);

    const message = await screen.findByText(tooMuch);
    expect(screen.getAllByText(tooMuch)).toHaveLength(1);
    expect(field('New monthly amount')).toHaveAccessibleDescription(message.textContent);
    expect(onSaved).not.toHaveBeenCalled();
    expect(await storedProfile()).toEqual(noChanges);
  });

  it('refuses when only two Changes together go over (AC-9)', async () => {
    // Gross pay is 8,000.00. Premiums 50.00, HSA 150.00, so 7,000.00 to the 401(k) fits alone.
    const profile = FinancialProfileSchema.parse({
      ...noChanges,
      scenarios: [
        {
          id: sampleIds.scenario,
          name: 'My scenario',
          changes: [
            {
              id: testId(40),
              kind: 'contribution-amount',
              accountId: sampleIds.account401k,
              fromPeriod: 6,
              monthlyContribution: 700_000,
            },
          ],
        },
      ],
    });
    const { user } = await show('contribution-amount', profile, { targetId: sampleIds.hsa });
    await fill(user, 'New monthly amount', '1000');
    await tapSave(user);

    expect(await screen.findByText(tooMuch)).toHaveTextContent('from June 2027');
    expect(await storedProfile()).toEqual(profile);
  });
});
