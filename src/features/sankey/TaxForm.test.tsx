import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { db } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { cents } from '@/engine/money';
import { goldenProfile, graphOf, nodeIn } from '@/features/sankey/__fixtures__/goldenGraph';
import { TaxForm } from '@/features/sankey/TaxForm';
import { sampleProfile } from '@/schemas/__fixtures__/profile';
import type { Assumptions, FinancialProfile } from '@/schemas/profile';
import type { TaxComponent } from '@/schemas/tax';

beforeEach(async () => {
  await db.profiles.clear();
});

const withAssumptions = (
  profile: FinancialProfile,
  change: Partial<Assumptions>,
): FinancialProfile => ({ ...profile, assumptions: { ...profile.assumptions, ...change } });

/** The profile of AC-14: gross pay 5,000, housing 1,500.50, single, no state tax. */
const f2 = goldenProfile('F2');
const newUser = withAssumptions(
  { ...f2, expenses: f2.expenses.map((e) => ({ ...e, monthlyAmount: cents(150_050) })) },
  { stateTaxRateBps: 0 },
);

async function openForm(profile: FinancialProfile, component?: TaxComponent) {
  await profileRepository.save(profile);
  const onSaved = vi.fn();
  render(<TaxForm assumptions={profile.assumptions} component={component} onSaved={onSaved} />);
  return onSaved;
}

const statusField = () => screen.getByLabelText('Filing status');
const rateField = () => screen.getByLabelText('State tax rate');
const ownAmountField = () => screen.getByLabelText('Your own monthly amount');

async function type(field: HTMLElement, text: string) {
  const user = userEvent.setup();
  await user.clear(field);
  if (text !== '') {
    await user.type(field, text);
  }
}
const save = () => userEvent.setup().click(screen.getByRole('button', { name: 'Save' }));

/** Waits for the Save and returns the stored profile. */
async function savedProfile(onSaved: ReturnType<typeof vi.fn>): Promise<FinancialProfile> {
  await waitFor(() => {
    expect(onSaved).toHaveBeenCalledOnce();
  });
  const profile = await profileRepository.load();
  if (!profile) {
    throw new Error('Nothing is saved');
  }
  return profile;
}

describe('TaxForm (AC-22)', () => {
  it('changes Take-home pay and Unallocated with a state rate of 5%', async () => {
    const onSaved = await openForm(newUser);
    expect(rateField()).toHaveValue('0');
    await type(rateField(), '5');
    await save();
    const graph = graphOf(await savedProfile(onSaved));
    expect(nodeIn(graph, 'take-home-pay').amount).toBe(394_917);
    expect(nodeIn(graph, 'unallocated').amount).toBe(244_867);
  });

  it("uses the user's own amount", async () => {
    const onSaved = await openForm(newUser, 'federal');
    expect(ownAmountField()).toHaveValue('');
    expect(ownAmountField()).toHaveAccessibleDescription('Leave it empty to use the estimate.');
    await type(ownAmountField(), '400');
    await save();
    expect(nodeIn(graphOf(await savedProfile(onSaved)), 'tax:federal')).toMatchObject({
      amount: 40_000,
      source: 'override',
    });
  });

  it('brings the estimate back when the own amount is cleared', async () => {
    const own = withAssumptions(newUser, {
      taxOverrides: { federal: cents(40_000), medicare: cents(100) },
    });
    const onSaved = await openForm(own, 'federal');
    expect(ownAmountField()).toHaveValue('400.00');
    await type(ownAmountField(), '');
    await save();
    const profile = await savedProfile(onSaved);
    expect(profile.assumptions.taxOverrides).toStrictEqual({ medicare: 100 });
    expect(nodeIn(graphOf(profile), 'tax:federal')).toMatchObject({
      amount: 41_833,
      source: 'estimate',
    });
  });

  it('keeps an own amount of 0, which is not the same as empty (EC-7)', async () => {
    const onSaved = await openForm(newUser, 'medicare');
    await type(ownAmountField(), '0');
    await save();
    expect(nodeIn(graphOf(await savedProfile(onSaved)), 'tax:medicare')).toMatchObject({
      amount: 0,
      source: 'override',
    });
  });

  it('has no field for an own amount in the tax settings', async () => {
    await openForm(newUser);
    expect(statusField()).toHaveValue('single');
    expect(rateField()).toBeInTheDocument();
    expect(screen.queryByLabelText('Your own monthly amount')).toBeNull();
  });

  it('changes the FilingStatus', async () => {
    const onSaved = await openForm(newUser);
    expect(screen.getAllByRole('option').map(({ textContent }) => textContent)).toEqual([
      'Single',
      'Married filing jointly',
      'Married filing separately',
      'Head of household',
    ]);
    await userEvent.setup().selectOptions(statusField(), 'Head of household');
    await save();
    expect((await savedProfile(onSaved)).assumptions.filingStatus).toBe('head-of-household');
  });

  it('writes only the changed fields, so an edit made elsewhere survives', async () => {
    const onSaved = await openForm(newUser, 'federal');
    const elsewhere = withAssumptions(newUser, {
      filingStatus: 'head-of-household',
      taxOverrides: { federal: cents(1), state: cents(2) },
    });
    await profileRepository.save(elsewhere);
    await type(rateField(), '5');
    await save();
    expect(await savedProfile(onSaved)).toEqual(
      withAssumptions(elsewhere, { stateTaxRateBps: 500 }),
    );
  });

  it.each([
    ['0', 0],
    ['5', 500],
    ['5.25', 525],
    ['20', 2_000],
  ])('accepts a state rate of "%s" (EC-18)', async (typed, bps) => {
    const onSaved = await openForm(withAssumptions(sampleProfile, { stateTaxRateBps: 100 }));
    await type(rateField(), typed);
    await save();
    expect((await savedProfile(onSaved)).assumptions.stateTaxRateBps).toBe(bps);
  });

  it.each(['', '5.125', '-1', '21', '20.01', 'abc'])(
    'refuses a state rate of "%s" (EC-18)',
    async (typed) => {
      const onSaved = await openForm(newUser);
      await type(rateField(), typed);
      await save();
      await waitFor(() => {
        expect(rateField()).toHaveAccessibleDescription(
          'Enter a percentage from 0 to 20, like 5.25.',
        );
      });
      expect(rateField()).toHaveValue(typed);
      expect(onSaved).not.toHaveBeenCalled();
      await expect(profileRepository.load()).resolves.toEqual(newUser);
    },
  );

  it('refuses another FilingStatus with two Earners (EC-16)', async () => {
    const couple = goldenProfile('F3');
    const onSaved = await openForm(couple);
    await userEvent.setup().selectOptions(statusField(), 'Single');
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only married-filing-jointly can have two earners.',
    );
    expect(statusField()).toHaveValue('single');
    expect(onSaved).not.toHaveBeenCalled();
    await expect(profileRepository.load()).resolves.toEqual(couple);
  });

  it('refuses an own amount that is not a dollar amount, or is negative', async () => {
    const onSaved = await openForm(newUser, 'state');
    await type(ownAmountField(), 'abc');
    await save();
    await waitFor(() => {
      expect(ownAmountField()).toHaveAccessibleDescription(
        /Enter a dollar amount like 1,250 or 1250\.50\.$/,
      );
    });
    await type(ownAmountField(), '-5');
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Amount must be zero or more.');
    expect(onSaved).not.toHaveBeenCalled();
  });
});
