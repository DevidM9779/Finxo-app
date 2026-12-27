import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { cents } from '@/engine/money';
import {
  field,
  fill,
  openSheet,
  resetItems,
  saveAndLoad,
  select,
  starterProfile,
  tapSave,
} from '@/features/items/__fixtures__/openSheets';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import type { FinancialProfile } from '@/schemas/profile';
import type { ProfileDebt } from '@/schemas/profileItems';

beforeEach(resetItems);

const addAsset = { kind: 'add', list: 'assets' } as const;
const editAsset = (id: string) => ({ kind: 'edit', list: 'assets', id }) as const;

const VALUE = 'Market value in December 2026';
const equityLine = () => screen.queryByText(/^Equity /)?.textContent;
const offeredDebts = () =>
  within(select('Linked debt'))
    .getAllByRole('option')
    .map((option) => option.textContent);

const autoLoan: ProfileDebt = {
  id: testId(80),
  name: 'Auto loan',
  form: 'amortized',
  loanType: 'auto',
  balance: cents(2_500_000),
  aprBps: 700,
  paymentTerms: { kind: 'term', remainingTermMonths: 48 },
};
const withAutoLoan = (balance = 2_500_000): FinancialProfile => ({
  ...sampleProfile,
  debts: [...sampleProfile.debts, { ...autoLoan, balance: cents(balance) }],
});

describe('the fields of an Asset (AC-4, AC-23)', () => {
  it('starts empty, without a linked debt', async () => {
    await openSheet(sampleProfile, addAsset);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Add asset');
    expect(field('Name')).toHaveValue('');
    expect(field(VALUE)).toHaveValue('');
    expect(field(VALUE)).toHaveAccessibleDescription(
      'What it could sell for today, not what you paid.',
    );
    expect(select('Linked debt')).toHaveDisplayValue('None');
    expect(select('Linked debt')).toHaveAccessibleDescription(
      'The loan that paid for it. Equity is the market value minus what you still owe.',
    );
  });

  it('needs a name (AC-7)', async () => {
    const { user } = await openSheet(sampleProfile, addAsset);
    await tapSave(user);
    expect(await screen.findByText('Enter a name.')).toBeInTheDocument();
  });

  it.each([
    ['Home', sampleIds.home],
    ['Car', sampleIds.car],
  ])('opens %s with its values, and changes nothing without an edit (AC-6)', async (name, id) => {
    const { user, onSaved } = await openSheet(sampleProfile, editAsset(id));
    expect(screen.getByRole('dialog')).toHaveAccessibleName(`Edit ${name}`);
    expect(field('Name')).toHaveValue(name);
    expect(await saveAndLoad(user, onSaved)).toEqual(sampleProfile);
  });
});

describe('Equity (AC-14)', () => {
  it('is shown as soon as a Debt is linked and the market value is valid', async () => {
    const { user, onSaved } = await openSheet(
      { ...sampleProfile, assets: sampleProfile.assets.slice(1) },
      addAsset,
    );
    await fill(user, 'Name', 'Home');
    await user.selectOptions(select('Linked debt'), 'Home loan ($200,000.00)');
    expect(equityLine()).toBeUndefined();
    await fill(user, VALUE, '325,000');
    expect(equityLine()).toBe('Equity $125,000.00');
    await fill(user, VALUE, 'abc');
    expect(equityLine()).toBeUndefined();
    await fill(user, VALUE, '325000');
    expect((await saveAndLoad(user, onSaved)).assets[1]).toMatchObject({
      name: 'Home',
      marketValue: 32_500_000,
      debtId: sampleIds.homeLoan,
    });
  });

  it('is negative when more is owed than the Asset is worth (E2, EC-17)', async () => {
    const { user } = await openSheet(withAutoLoan(), editAsset(sampleIds.car));
    expect(equityLine()).toBeUndefined();
    await user.selectOptions(select('Linked debt'), 'Auto loan ($25,000.00)');
    expect(equityLine()).toBe('Equity -$7,000.00');
  });

  it.each(['-1', '-90071992547409.91'])(
    'is not shown for a market value of %s, which is refused at Save',
    async (value) => {
      const { user, onSaved } = await openSheet(sampleProfile, editAsset(sampleIds.home));
      await user.clear(field(VALUE));
      // In one step: the smallest amount that can be read is too low to subtract a balance from.
      await user.click(field(VALUE));
      await user.paste(value);
      expect(equityLine()).toBeUndefined();
      expect(field(VALUE)).toHaveValue(value);
      await tapSave(user);
      expect(await screen.findByText('Amount must be zero or more.')).toBeInTheDocument();
      expect(onSaved).not.toHaveBeenCalled();
    },
  );

  it('is the market value when the Debt is paid off (E4, EC-17)', async () => {
    const { user } = await openSheet(withAutoLoan(0), editAsset(sampleIds.car));
    await user.selectOptions(select('Linked debt'), 'Auto loan ($0.00)');
    expect(equityLine()).toBe('Equity $18,000.00');
  });
});

describe('the linked debt', () => {
  it("doesn't offer a Debt that is linked to another Asset (EC-18)", async () => {
    await openSheet(sampleProfile, editAsset(sampleIds.car));
    expect(offeredDebts()).toEqual(['None', 'Credit card ($5,000.00)']);
  });

  it('offers the Debt that is linked to this Asset', async () => {
    await openSheet(sampleProfile, editAsset(sampleIds.home));
    expect(select('Linked debt')).toHaveDisplayValue('Home loan ($200,000.00)');
    expect(offeredDebts()).toHaveLength(3);
  });

  it('is missing without a Debt to link (EC-18)', async () => {
    const { user, onSaved } = await openSheet(starterProfile, addAsset);
    expect(screen.queryByRole('combobox')).toBeNull();
    await fill(user, 'Name', 'Car');
    await fill(user, VALUE, '18000');
    const { assets } = await saveAndLoad(user, onSaved);
    expect(assets).toMatchObject([{ name: 'Car', marketValue: 1_800_000 }]);
    expect(assets[0]).not.toHaveProperty('debtId');
  });

  it('"None" stores the Asset without a link', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, editAsset(sampleIds.home));
    await user.selectOptions(select('Linked debt'), 'None');
    expect(equityLine()).toBeUndefined();
    const { assets, debts } = await saveAndLoad(user, onSaved);
    expect(assets[0]).toEqual({ id: sampleIds.home, name: 'Home', marketValue: 32_500_000 });
    expect(debts).toEqual(sampleProfile.debts);
  });
});
