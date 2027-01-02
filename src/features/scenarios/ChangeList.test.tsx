import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { db } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { ChangeList } from '@/features/scenarios/ChangeList';
import { useScenarioStore } from '@/features/scenarios/scenarioStore';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

beforeEach(async () => {
  await db.profiles.clear();
  useScenarioStore.setState(useScenarioStore.getInitialState());
});

const show = (profile: FinancialProfile = sampleProfile) => {
  render(<ChangeList profile={profile} horizonPeriods={325} />);
  return userEvent.setup();
};
const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const ADD_BUTTONS = [
  'Pay extra on a debt',
  'Change an expense',
  'Change a contribution',
  'Add an account',
];
const shownButtons = () => ADD_BUTTONS.filter((name) => button(name) !== null);

const noChanges = FinancialProfileSchema.parse({ ...sampleProfile, scenarios: [] });

describe('ChangeList (AC-13)', () => {
  it('lists every Change, and opens its form with a tap', async () => {
    const user = show();
    const rows = within(screen.getByRole('list')).getAllByRole('button');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveAccessibleName('Home loan $200.00 extra a month, from December 2026');

    await user.click(screen.getByRole('button', { name: /^Dining out/ }));
    expect(useScenarioStore.getState().form).toEqual({
      kind: 'edit',
      id: sampleIds.expenseChange,
    });
  });

  it('says that there are no Changes, without "Remove all changes"', () => {
    show(noChanges);
    expect(screen.getByText('No changes yet. Add one to see how it could play out.')).toBeVisible();
    expect(button('Remove all changes')).toBeNull();
  });

  it.each([
    ['Pay extra on a debt', { kind: 'add', change: 'extra-payment' }],
    ['Change an expense', { kind: 'add', change: 'expense-amount' }],
    ['Change a contribution', { kind: 'add', change: 'contribution-amount' }],
    ['Add an account', { kind: 'add-account' }],
  ] as const)('opens the form of "%s"', async (name, form) => {
    const user = show();
    await user.click(screen.getByRole('button', { name }));
    expect(useScenarioStore.getState().form).toEqual(form);
  });

  it.each([
    ['without Debts', { debts: [], assets: [] }, ADD_BUTTONS.slice(1)],
    ['without Expenses', { expenses: [] }, ADD_BUTTONS.filter((n) => n !== 'Change an expense')],
    [
      'without Accounts',
      { accounts: [] },
      ADD_BUTTONS.filter((n) => n !== 'Change a contribution'),
    ],
    [
      'with only paid-off Debts',
      { debts: sampleProfile.debts.map((debt) => ({ ...debt, balance: 0 })) },
      ADD_BUTTONS.slice(1),
    ],
    [
      'with 20 Accounts',
      {
        accounts: Array.from({ length: 20 }, (_, i) => ({
          ...sampleProfile.accounts[2],
          id: testId(100 + i),
        })),
      },
      ADD_BUTTONS.slice(0, 3),
    ],
  ])('leaves out the buttons that nothing could apply to %s (EC-14)', (_label, edit, expected) => {
    show(FinancialProfileSchema.parse({ ...sampleProfile, ...edit, scenarios: [] }));
    expect(shownButtons()).toEqual(expected);
  });

  it('has no buttons to add at 50 Changes (EC-14)', () => {
    const changes = Array.from({ length: 50 }, (_, i) => ({
      id: testId(200 + i),
      kind: 'expense-amount',
      expenseId: sampleIds.diningOut,
      fromPeriod: i,
      monthlyAmount: 100,
    }));
    show(
      FinancialProfileSchema.parse({
        ...sampleProfile,
        scenarios: [{ id: sampleIds.scenario, name: 'My scenario', changes }],
      }),
    );
    expect(shownButtons()).toEqual([]);
    expect(screen.getByText("You've reached the limit of 50 changes.")).toBeVisible();
  });

  it('asks before it removes all Changes (AC-15)', async () => {
    await profileRepository.save(sampleProfile);
    const user = show();
    await user.click(screen.getByRole('button', { name: 'Remove all changes' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName('Remove all changes?');
    expect(dialog).toHaveTextContent('Your numbers stay as they are.');

    await user.click(within(dialog).getByRole('button', { name: 'Keep' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await profileRepository.load()).toEqual(sampleProfile);

    await user.click(screen.getByRole('button', { name: 'Remove all changes' }));
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(async () => {
      expect((await profileRepository.load())?.scenarios[0]?.changes).toEqual([]);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows item names as plain text (EC-23)', () => {
    show({
      ...sampleProfile,
      debts: sampleProfile.debts.map((debt) => ({ ...debt, name: '<b>Loan</b>' })),
    });
    expect(screen.getByText('<b>Loan</b>')).toBeVisible();
  });
});
