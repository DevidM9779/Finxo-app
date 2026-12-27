import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  field,
  fill,
  openSheet,
  resetItems,
  saveAndLoad,
} from '@/features/items/__fixtures__/openSheets';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';

beforeEach(resetItems);

describe('OtherIncomeForm (AC-4)', () => {
  it('adds an OtherIncome', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, { kind: 'add', list: 'otherIncomes' });
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Add other income');
    expect(field('Monthly amount after tax')).toHaveAccessibleDescription(
      'For example side income or child support, after any tax.',
    );
    await fill(user, 'Name', 'Child support');
    await fill(user, 'Monthly amount after tax', '250');
    const { otherIncomes, ...rest } = await saveAndLoad(user, onSaved);
    expect(otherIncomes).toMatchObject([
      ...sampleProfile.otherIncomes,
      { name: 'Child support', monthlyAmount: 25_000 },
    ]);
    expect({ ...rest, otherIncomes: sampleProfile.otherIncomes }).toEqual(sampleProfile);
  });

  it('opens with the stored values and changes nothing without an edit (AC-6)', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, {
      kind: 'edit',
      list: 'otherIncomes',
      id: sampleIds.rentalIncome,
    });
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Edit Rental income');
    expect(field('Name')).toHaveValue('Rental income');
    expect(field('Monthly amount after tax')).toHaveValue('400.00');
    expect(await saveAndLoad(user, onSaved)).toEqual(sampleProfile);
  });
});
