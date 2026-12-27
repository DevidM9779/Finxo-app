import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { cents } from '@/engine/money';
import {
  field,
  fill,
  openSheet,
  resetItems,
  saveAndLoad,
  starterProfile,
  storedProfile,
  tapSave,
} from '@/features/items/__fixtures__/openSheets';
import { graphOf, nodeIn } from '@/features/sankey/__fixtures__/goldenGraph';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';
import type { Assumptions, FinancialProfile } from '@/schemas/profile';

beforeEach(resetItems);

const addEarner = { kind: 'add', list: 'earners' } as const;
const editYou = { kind: 'edit', list: 'earners', id: sampleIds.you } as const;

const withAssumptions = (
  profile: FinancialProfile,
  change: Partial<Assumptions>,
): FinancialProfile => ({ ...profile, assumptions: { ...profile.assumptions, ...change } });

const STATUS_NOTE = /^Two earners are estimated as Married filing jointly\./;
const TAX_NOTE = 'Your own tax amounts stay the same. Check that they still fit.';

describe('adding a second Earner (AC-11)', () => {
  it('stores both and the FilingStatus in one step, with the amounts of the spec', async () => {
    const { user, onSaved } = await openSheet(starterProfile, addEarner);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Add earner');
    expect(field('Gross monthly pay')).toHaveAccessibleDescription('Before taxes and deductions.');
    expect(field('Benefit premiums a month')).toHaveAccessibleDescription(
      'Health, dental or vision premiums taken from this paycheck before tax.',
    );
    expect(
      screen.getByText(
        'Two earners are estimated as Married filing jointly. Saving changes your filing status from Single.',
      ),
    ).toBeInTheDocument();

    await fill(user, 'Name', 'Sam');
    await fill(user, 'Gross monthly pay', '3,000');
    await fill(user, 'Benefit premiums a month', '0');
    const profile = await saveAndLoad(user, onSaved);
    expect(profile.earners).toMatchObject([
      { name: 'You', grossMonthlyIncome: 500_000 },
      { name: 'Sam', grossMonthlyIncome: 300_000, benefitPremiums: 0 },
    ]);
    expect(profile.assumptions).toEqual({
      ...starterProfile.assumptions,
      filingStatus: 'married-filing-jointly',
    });

    const graph = graphOf(profile);
    expect(nodeIn(graph, 'tax:federal').amount).toBe(59_667);
    expect(nodeIn(graph, 'tax:socialSecurity').amount).toBe(49_600);
    expect(nodeIn(graph, 'tax:medicare').amount).toBe(11_600);
    expect(nodeIn(graph, 'take-home-pay').amount).toBe(679_133);
    expect(nodeIn(graph, 'unallocated').amount).toBe(529_083);
  });

  it('names the current FilingStatus', async () => {
    await openSheet(
      withAssumptions(starterProfile, { filingStatus: 'head-of-household' }),
      addEarner,
    );
    expect(screen.getByText(STATUS_NOTE)).toHaveTextContent(/from Head of household\.$/);
  });

  it('says nothing about the FilingStatus when it is already joint', async () => {
    await openSheet(
      withAssumptions(starterProfile, { filingStatus: 'married-filing-jointly' }),
      addEarner,
    );
    expect(screen.queryByText(STATUS_NOTE)).toBeNull();
  });

  it("says that the user's own tax amounts stay, only when there are any (EC-16)", async () => {
    const taxOverrides = { federal: cents(40_000) };
    const { user, onSaved } = await openSheet(
      withAssumptions(starterProfile, { taxOverrides }),
      addEarner,
    );
    expect(screen.getByText(TAX_NOTE)).toBeInTheDocument();
    await fill(user, 'Name', 'Sam');
    await fill(user, 'Gross monthly pay', '3000');
    await fill(user, 'Benefit premiums a month', '0');
    expect((await saveAndLoad(user, onSaved)).assumptions.taxOverrides).toEqual(taxOverrides);
  });

  it('has no line about tax amounts without a TaxOverride', async () => {
    await openSheet(starterProfile, addEarner);
    expect(screen.queryByText(TAX_NOTE)).toBeNull();
  });

  it('needs a name (AC-7)', async () => {
    const { user } = await openSheet(starterProfile, addEarner);
    await tapSave(user);
    expect(await screen.findByText('Enter a name.')).toBeInTheDocument();
  });
});

describe('editing an Earner', () => {
  it('opens with the stored values and changes nothing without an edit (AC-6)', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, editYou);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Edit You');
    expect(field('Name')).toHaveValue('You');
    expect(field('Gross monthly pay')).toHaveValue('8000.00');
    expect(field('Benefit premiums a month')).toHaveValue('50.00');
    expect(screen.queryByText(STATUS_NOTE)).toBeNull();
    expect(await saveAndLoad(user, onSaved)).toEqual(sampleProfile);
  });

  it('refuses pay below the PreTaxDeductions, and stores nothing (EC-8)', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, editYou);
    // The 401(k), the payroll HSA and the premiums take $700.00.
    await fill(user, 'Gross monthly pay', '699.99');
    await tapSave(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Pre-tax deductions cannot be more than gross pay.',
    );
    expect(field('Gross monthly pay')).toHaveValue('699.99');
    expect(onSaved).not.toHaveBeenCalled();
    expect(await storedProfile()).toEqual(sampleProfile);
  });
});
