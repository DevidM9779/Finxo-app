import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { vi, type Mock } from 'vitest';

import { db } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { cents } from '@/engine/money';
import { ItemSheets } from '@/features/items/ItemSheets';
import { useItemsStore, type OpenSheet } from '@/features/items/itemsStore';
import { useStoredProfile } from '@/lib/useStoredProfile';
import { testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import type { Expense } from '@/schemas/profileItems';

/** Shared by the tests of the item forms: real sheets on a real (in-memory) database. */

export const starterIds = { you: testId(1), housing: testId(2) };

export const starterHousing: Expense = {
  id: starterIds.housing,
  name: 'Housing',
  category: 'housing',
  monthlyAmount: cents(150_050),
};

/** The profile that quick start leaves (spec 006, `starterProfile`). */
export const starterProfile: FinancialProfile = FinancialProfileSchema.parse({
  startMonth: '2026-12',
  earners: [{ id: starterIds.you, name: 'You', grossMonthlyIncome: 500_000, benefitPremiums: 0 }],
  otherIncomes: [],
  expenses: [starterHousing],
  debts: [],
  accounts: [],
  assets: [],
  assumptions: {},
  scenarios: [],
});

/** Stands in for a screen: shows the open sheet for the stored profile. */
function SheetHost({ onSaved }: { onSaved: () => void }) {
  const stored = useStoredProfile();
  return stored.status === 'ready'
    ? createElement(ItemSheets, { profile: stored.profile, onSaved })
    : null;
}

export async function resetItems(): Promise<void> {
  await db.profiles.clear();
  useItemsStore.setState(useItemsStore.getInitialState());
}

/** Saves the profile, opens the sheet and waits for it. */
export async function openSheet(profile: FinancialProfile, sheet: OpenSheet) {
  await profileRepository.save(profile);
  const onSaved = vi.fn<() => void>();
  render(createElement(SheetHost, { onSaved }));
  act(() => {
    useItemsStore.getState().open(sheet);
  });
  await screen.findByRole('dialog');
  return { onSaved, user: userEvent.setup() };
}

export async function storedProfile(): Promise<FinancialProfile> {
  const profile = await profileRepository.load();
  if (!profile) {
    throw new Error('Nothing is stored');
  }
  return profile;
}

type User = ReturnType<typeof userEvent.setup>;

export const field = (label: string) => screen.getByRole('textbox', { name: label });
export const choice = (label: string) => screen.getByRole('radio', { name: label });
export const select = (label: string) => screen.getByRole('combobox', { name: label });

/** Replaces what is in a text field. */
export async function fill(user: User, label: string, text: string): Promise<void> {
  await user.clear(field(label));
  if (text !== '') {
    await user.type(field(label), text);
  }
}

export const tapSave = (user: User) => user.click(screen.getByRole('button', { name: 'Save' }));

/** Waits until a Save is done and returns the stored profile. */
export async function afterSave(onSaved: Mock<() => void>): Promise<FinancialProfile> {
  await waitFor(() => {
    if (onSaved.mock.calls.length === 0) {
      throw new Error('Not saved yet');
    }
  });
  return storedProfile();
}

/** Taps Save, waits until it is done and returns the stored profile. */
export async function saveAndLoad(
  user: User,
  onSaved: Mock<() => void>,
): Promise<FinancialProfile> {
  await tapSave(user);
  return afterSave(onSaved);
}
