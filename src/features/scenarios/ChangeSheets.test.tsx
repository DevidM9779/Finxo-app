import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { removeChange } from '@/db/changeScenario';
import { db } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { field, fill, select, tapSave } from '@/features/items/__fixtures__/openSheets';
import { ChangeSheets } from '@/features/scenarios/ChangeSheets';
import { useScenarioStore, type OpenChangeForm } from '@/features/scenarios/scenarioStore';
import { useStoredProfile } from '@/lib/useStoredProfile';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';

beforeEach(async () => {
  await db.profiles.clear();
  useScenarioStore.setState(useScenarioStore.getInitialState());
});

function Host({ onSaved }: { onSaved: () => void }) {
  const stored = useStoredProfile();
  return stored.status === 'ready' ? (
    <ChangeSheets profile={stored.profile} onSaved={onSaved} />
  ) : null;
}

async function show(form: OpenChangeForm) {
  await profileRepository.save(sampleProfile);
  const onSaved = vi.fn();
  const view = render(<Host onSaved={onSaved} />);
  act(() => {
    useScenarioStore.getState().open(form);
  });
  await screen.findByRole('dialog');
  return { onSaved, user: userEvent.setup(), ...view };
}

describe('ChangeSheets', () => {
  it.each([
    [{ kind: 'add', change: 'extra-payment' }, 'Pay extra on a debt'],
    [{ kind: 'add', change: 'expense-amount' }, 'Change an expense'],
    [{ kind: 'add', change: 'contribution-amount' }, 'Change a contribution'],
    [{ kind: 'add-account' }, 'Add an account'],
    [{ kind: 'edit', id: sampleIds.extraPaymentChange }, 'Extra payment on Home loan'],
    [{ kind: 'edit', id: sampleIds.expenseChange }, 'New amount for Dining out'],
    [{ kind: 'edit', id: sampleIds.contributionChange }, 'New contribution to 401(k)'],
  ] as const)('opens the form of %o', async (form, title) => {
    await show(form);
    expect(screen.getByRole('dialog')).toHaveAccessibleName(title);
  });

  it('fills in the item, and closes after a Save', async () => {
    const { user, onSaved } = await show({
      kind: 'add',
      change: 'expense-amount',
      targetId: sampleIds.groceries,
    });
    expect(select('Expense')).toHaveDisplayValue('Groceries');
    await fill(user, 'New monthly amount', '500');
    await tapSave(user);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(onSaved).toHaveBeenCalledOnce();
    expect(useScenarioStore.getState().form).toBeNull();
  });

  it('closes the form when its Change is gone (EC-20)', async () => {
    await show({ kind: 'edit', id: sampleIds.expenseChange });
    expect(field('New monthly amount')).toHaveValue('300.00');
    await act(() =>
      profileRepository.update((current) =>
        removeChange(current ?? sampleProfile, sampleIds.expenseChange),
      ),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(useScenarioStore.getState().form).toBeNull();
  });

  it('closes when the screen is left', async () => {
    const { unmount } = await show({ kind: 'add', change: 'expense-amount' });
    unmount();
    expect(useScenarioStore.getState().form).toBeNull();
  });
});
