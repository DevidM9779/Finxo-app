import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { profileRepository } from '@/db/profileRepository';
import { cents } from '@/engine/money';
import {
  afterSave,
  field,
  fill,
  openSheet,
  resetItems,
  saveAndLoad,
  select,
  storedProfile,
  tapSave,
} from '@/features/items/__fixtures__/openSheets';
import { useItemsStore } from '@/features/items/itemsStore';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';
import { ItemIdSchema } from '@/schemas/item';
import type { FinancialProfile } from '@/schemas/profile';
import type { Expense } from '@/schemas/profileItems';

beforeEach(resetItems);

const addExpense = { kind: 'add', list: 'expenses' } as const;
const editGroceries = { kind: 'edit', list: 'expenses', id: sampleIds.groceries } as const;

describe('adding an item (AC-4, AC-5)', () => {
  it('starts empty and stores a new item with a UUID', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, addExpense);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Add expense');
    expect(select('Category')).toHaveDisplayValue('Choose a category');
    expect(field('Name')).toHaveValue('');
    expect(field('Monthly amount')).toHaveValue('');

    await user.selectOptions(select('Category'), 'Utilities');
    expect(field('Name')).toHaveAttribute('placeholder', 'Utilities');
    await fill(user, 'Monthly amount', '85.50');
    const { expenses } = await saveAndLoad(user, onSaved);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(expenses.slice(0, 3)).toEqual(sampleProfile.expenses);
    expect(expenses[3]).toMatchObject({
      name: 'Utilities',
      category: 'utilities',
      monthlyAmount: 8_550,
    });
    expect(ItemIdSchema.safeParse(expenses[3]?.id).success).toBe(true);
  });

  it('can start with a category', async () => {
    await openSheet(sampleProfile, { ...addExpense, category: 'dining' });
    expect(select('Category')).toHaveDisplayValue('Dining');
  });

  it('stores one item after two quick taps on Save (EC-11)', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, addExpense);
    await user.selectOptions(select('Category'), 'Other');
    await fill(user, 'Monthly amount', '10');
    const save = screen.getByRole('button', { name: 'Save' });
    act(() => {
      save.click();
      save.click();
    });
    expect((await afterSave(onSaved)).expenses).toHaveLength(4);
    // The second tap has had its turn too by the time the database is idle.
    await waitFor(async () => {
      expect((await storedProfile()).expenses).toHaveLength(4);
    });
  });
});

describe('editing an item (AC-4, AC-6)', () => {
  it('opens with the stored values, and saving without a change stores an equal profile', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, editGroceries);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Edit Groceries');
    expect(select('Category')).toHaveDisplayValue('Groceries');
    expect(field('Name')).toHaveValue('Groceries');
    expect(field('Monthly amount')).toHaveValue('600.00');
    expect(await saveAndLoad(user, onSaved)).toEqual(sampleProfile);
  });

  const withExpenses = (change: (expense: Expense) => Expense): FinancialProfile => ({
    ...sampleProfile,
    expenses: sampleProfile.expenses.map(change),
  });

  it('stores only that item, and the last Save counts (EC-13)', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, editGroceries);
    // Another tab edits this item and the others.
    const elsewhere = (expense: Expense) => ({ ...expense, monthlyAmount: cents(123) });
    await act(() => profileRepository.save(withExpenses(elsewhere)));
    // The edit made elsewhere doesn't change what the user sees in the form.
    expect(field('Monthly amount')).toHaveValue('600.00');
    await fill(user, 'Name', 'Food');
    expect(await saveAndLoad(user, onSaved)).toEqual(
      withExpenses((expense) =>
        expense.id === sampleIds.groceries ? { ...expense, name: 'Food' } : elsewhere(expense),
      ),
    );
  });

  it('closes when the item is removed in another tab, and recreates nothing (EC-12)', async () => {
    const { onSaved } = await openSheet(sampleProfile, editGroceries);
    const without = {
      ...sampleProfile,
      expenses: sampleProfile.expenses.filter(({ id }) => id !== sampleIds.groceries),
    };
    await act(() => profileRepository.save(without));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(useItemsStore.getState().sheet).toBeNull();
    // It doesn't jump open again when the item comes back.
    await act(() => profileRepository.save(sampleProfile));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
  });
});

describe('a refused Save (AC-5)', () => {
  it('keeps the typed values, stores nothing and shows the reason next to the field', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, editGroceries);
    await fill(user, 'Monthly amount', 'abc');
    await tapSave(user);
    await waitFor(() => {
      expect(field('Monthly amount')).toHaveAccessibleDescription(
        'Enter a dollar amount like 1,250 or 1250.50.',
      );
    });
    expect(field('Monthly amount')).toHaveValue('abc');
    expect(onSaved).not.toHaveBeenCalled();
    expect(await storedProfile()).toEqual(sampleProfile);
  });

  it('says when an amount is too large to estimate (EC-9)', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, editGroceries);
    await fill(user, 'Monthly amount', '90071992547409.91');
    await tapSave(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That amount is too large to estimate.',
    );
    expect(field('Monthly amount')).toHaveValue('90071992547409.91');
    expect(onSaved).not.toHaveBeenCalled();
    expect(await storedProfile()).toEqual(sampleProfile);
  });
});

describe('closing a form (EC-14)', () => {
  it('closes at once without a change', async () => {
    const { user } = await openSheet(sampleProfile, editGroceries);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks after a change, but not when the change was undone', async () => {
    const { user } = await openSheet(sampleProfile, editGroceries);
    await fill(user, 'Name', 'Food');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Discard your changes?');
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(field('Name')).toHaveValue('Food');

    await fill(user, 'Name', 'Groceries');
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('drops the changes with "Discard"', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, editGroceries);
    await fill(user, 'Name', 'Food');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
    expect(await storedProfile()).toEqual(sampleProfile);
  });
});

describe('the store (AC-27)', () => {
  it('holds only which sheet is open', async () => {
    const { user } = await openSheet(sampleProfile, editGroceries);
    await fill(user, 'Name', 'Food');
    const { sheet, ...rest } = useItemsStore.getState();
    expect(sheet).toEqual(editGroceries);
    expect(Object.values(rest).every((value) => typeof value === 'function')).toBe(true);
  });
});
