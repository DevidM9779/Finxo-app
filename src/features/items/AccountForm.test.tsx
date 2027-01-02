import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { profileRepository } from '@/db/profileRepository';
import { AccountForm } from '@/features/items/AccountForm';
import {
  choice,
  field,
  fill,
  openSheet,
  resetItems,
  saveAndLoad,
  select,
  starterIds,
  starterProfile,
  storedProfile,
  tapSave,
} from '@/features/items/__fixtures__/openSheets';
import { graphOf, nodeIn } from '@/features/sankey/__fixtures__/goldenGraph';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

beforeEach(resetItems);

const addAccount = { kind: 'add', list: 'accounts' } as const;
const samId = testId(70);

/** `starterProfile` with a second Earner, "Sam". */
const coupleProfile: FinancialProfile = FinancialProfileSchema.parse({
  ...starterProfile,
  earners: [
    ...starterProfile.earners,
    { id: samId, name: 'Sam', grossMonthlyIncome: 300_000, benefitPremiums: 0 },
  ],
  assumptions: { ...starterProfile.assumptions, filingStatus: 'married-filing-jointly' },
});

const group = (name: string) => screen.queryByRole('group', { name });
const button = (name: string) => screen.queryByRole('button', { name });
const federalTaxOf = (profile: FinancialProfile) => nodeIn(graphOf(profile), 'tax:federal').amount;

type User = Awaited<ReturnType<typeof openSheet>>['user'];

async function fillAccount(user: User, type: string, contribution = '300') {
  await user.selectOptions(select('Type'), type);
  await fill(user, 'Balance in December 2026', '0');
  await fill(user, 'Monthly contribution', contribution);
}

/** Opens a new 401(k) with an EmployerMatch of one empty tier. */
async function openWithMatch() {
  const opened = await openSheet(starterProfile, addAccount);
  await fillAccount(opened.user, '401(k)');
  await opened.user.click(choice('Mostly stocks'));
  await opened.user.click(choice('My employer adds money'));
  return opened;
}

describe('the fields of an Account (AC-4, AC-10)', () => {
  it('shows only the fields of the chosen type', async () => {
    const { user } = await openSheet(starterProfile, addAccount);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Add account');
    expect(select('Type')).toHaveDisplayValue('Choose a type');
    const parts = () => ({
      funding: group('How is it funded?') !== null,
      match: group('Employer match') !== null,
    });
    expect(parts()).toEqual({ funding: false, match: false });
    for (const [type, expected] of [
      ['401(k)', { funding: false, match: true }],
      ['Roth 401(k)', { funding: false, match: true }],
      ['Traditional IRA', { funding: false, match: false }],
      ['Roth IRA', { funding: false, match: false }],
      ['HSA', { funding: true, match: false }],
      ['Brokerage', { funding: false, match: false }],
      ['Savings', { funding: false, match: false }],
    ] as const) {
      await user.selectOptions(select('Type'), type);
      expect(field('Name')).toHaveAttribute('placeholder', type);
      expect(parts()).toEqual(expected);
      // One Earner: the form fills this in without asking.
      expect(group('Whose paycheck?')).toBeNull();
    }
  });

  it('explains the fields', async () => {
    const { user } = await openSheet(starterProfile, addAccount);
    expect(field('Monthly contribution')).toHaveAccessibleDescription(
      "What you put in, without any employer match. Finxo doesn't check yearly IRS limits.",
    );
    expect(group('How is it invested now?')).toHaveAccessibleDescription(
      "Your statement or your plan's website shows the mix.",
    );
    await user.selectOptions(select('Type'), 'HSA');
    expect(choice('From a paycheck')).toHaveAccessibleDescription('Taken out before tax.');
    expect(choice('From your own money')).toHaveAccessibleDescription(
      'Paid from take-home pay. Finxo leaves out the tax deduction this can bring.',
    );
  });

  it.each(sampleProfile.accounts.map(({ name, id }) => [name, id]))(
    'opens %s with its values, and changes nothing without an edit (AC-6)',
    async (name, id) => {
      const { user, onSaved } = await openSheet(sampleProfile, {
        kind: 'edit',
        list: 'accounts',
        id,
      });
      expect(screen.getByRole('dialog')).toHaveAccessibleName(`Edit ${name}`);
      expect(field('Name')).toHaveValue(name);
      expect(await saveAndLoad(user, onSaved)).toEqual(sampleProfile);
    },
  );

  it('stores the 401(k) with its EmployerMatch, with the amounts of AC-8', async () => {
    const { user, onSaved } = await openWithMatch();
    await fill(user, 'Tier 1 match rate', '50');
    await fill(user, 'Tier 1 share of pay', '6');
    const profile = await saveAndLoad(user, onSaved);
    expect(profile.accounts).toMatchObject([
      {
        name: '401(k)',
        type: '401k',
        monthlyContribution: 30_000,
        allocation: { stocksBps: 8_000, bondsBps: 2_000, cashBps: 0 },
        employerMatch: { tiers: [{ matchRateBps: 5_000, payShareBps: 600 }] },
        earnerId: starterIds.you,
      },
    ]);
    const graph = graphOf(profile);
    expect(nodeIn(graph, 'tax:federal').amount).toBe(38_233);
    expect(nodeIn(graph, 'take-home-pay').amount).toBe(393_517);
    expect(nodeIn(graph, 'employer-match').amount).toBe(15_000);
    expect(nodeIn(graph, `account:${profile.accounts[0]?.id ?? ''}`).amount).toBe(45_000);
    expect(nodeIn(graph, 'unallocated').amount).toBe(243_467);
  });

  it('does not store what no longer applies after changing the type (EC-15)', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, {
      kind: 'edit',
      list: 'accounts',
      id: sampleIds.account401k,
    });
    await user.selectOptions(select('Type'), 'Traditional IRA');
    const { accounts } = await saveAndLoad(user, onSaved);
    expect(accounts[0]).toEqual({
      id: sampleIds.account401k,
      name: '401(k)',
      type: 'ira',
      balance: 2_500_000,
      monthlyContribution: 50_000,
      allocation: { stocksBps: 8_000, bondsBps: 2_000, cashBps: 0 },
    });
  });
});

describe('who funds it (AC-10)', () => {
  it('asks "Whose paycheck?" only with two Earners, with nothing selected', async () => {
    const { user, onSaved } = await openSheet(coupleProfile, addAccount);
    await fillAccount(user, 'Roth IRA');
    expect(group('Whose paycheck?')).toBeNull();
    await user.selectOptions(select('Type'), 'Roth 401(k)');
    await user.click(choice('All stocks'));
    expect(choice('You')).not.toBeChecked();
    expect(choice('Sam')).not.toBeChecked();
    await tapSave(user);
    await waitFor(() => {
      expect(group('Whose paycheck?')).toHaveAccessibleDescription('Choose one.');
    });

    await user.click(choice('Sam'));
    const { accounts } = await saveAndLoad(user, onSaved);
    expect(accounts).toMatchObject([{ type: 'roth-401k', earnerId: samId }]);
  });

  it.each([
    { funding: 'From a paycheck', earnerId: starterIds.you, lowersTaxes: true },
    { funding: 'From your own money', earnerId: undefined, lowersTaxes: false },
  ])('an HSA funded "$funding"', async ({ funding, earnerId, lowersTaxes }) => {
    const { user, onSaved } = await openSheet(starterProfile, addAccount);
    await fillAccount(user, 'HSA');
    await user.click(choice('All cash'));
    expect(choice('From a paycheck')).not.toBeChecked();
    expect(choice('From your own money')).not.toBeChecked();
    await user.click(choice(funding));
    const profile = await saveAndLoad(user, onSaved);
    expect(profile.accounts[0]?.earnerId).toBe(earnerId);
    expect(federalTaxOf(profile) < federalTaxOf(starterProfile)).toBe(lowersTaxes);
  });

  it('asks whose paycheck funds an HSA, unless it is the own money', async () => {
    const { user } = await openSheet(coupleProfile, addAccount);
    await user.selectOptions(select('Type'), 'HSA');
    expect(group('Whose paycheck?')).toBeNull();
    await user.click(choice('From a paycheck'));
    expect(group('Whose paycheck?')).not.toBeNull();
    await user.click(choice('From your own money'));
    expect(group('Whose paycheck?')).toBeNull();
  });

  it('refuses a contribution above gross pay, and stores nothing (EC-8)', async () => {
    const { user, onSaved } = await openSheet(starterProfile, addAccount);
    await fillAccount(user, '401(k)', '5,000.01');
    await user.click(choice('All stocks'));
    await tapSave(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Pre-tax deductions cannot be more than gross pay.',
    );
    expect(onSaved).not.toHaveBeenCalled();
    expect(await storedProfile()).toEqual(starterProfile);
  });
});

describe('the allocation (AC-9, EC-6)', () => {
  const selected = () =>
    within(group('How is it invested now?') ?? document.body)
      .getAllByRole<HTMLInputElement>('radio')
      .filter(({ checked }) => checked)
      .map(({ value }) => value);

  it('has nothing selected, and needs a choice', async () => {
    const { user } = await openSheet(starterProfile, addAccount);
    expect(
      within(group('How is it invested now?') ?? document.body).getAllByRole('radio'),
    ).toHaveLength(5);
    await fillAccount(user, 'Brokerage');
    expect(selected()).toEqual([]);
    await tapSave(user);
    expect(await screen.findByText('Choose how it is invested now.')).toBeInTheDocument();
  });

  it('starts with "All cash" for savings, and drops that again for another type', async () => {
    const { user } = await openSheet(starterProfile, addAccount);
    await user.selectOptions(select('Type'), 'Savings');
    expect(selected()).toEqual(['all-cash']);
    await user.selectOptions(select('Type'), 'Brokerage');
    expect(selected()).toEqual([]);
  });

  it('keeps what the user chose when the type changes', async () => {
    const { user } = await openSheet(starterProfile, addAccount);
    await user.click(choice('All stocks'));
    await user.selectOptions(select('Type'), 'Savings');
    expect(selected()).toEqual(['all-stocks']);
    await user.click(choice('All cash'));
    await user.selectOptions(select('Type'), 'Brokerage');
    expect(selected()).toEqual(['all-cash']);
  });

  it('shows the total of the percentages while typing', async () => {
    const { user, onSaved } = await openSheet(starterProfile, addAccount);
    await fillAccount(user, 'Brokerage');
    expect(screen.queryByText(/^Total:/)).toBeNull();
    await user.click(choice('Enter percentages'));
    expect(screen.getByText('Total: 0%')).toBeInTheDocument();
    await fill(user, 'Stocks', '62.5');
    expect(screen.getByText('Total: 62.5%')).toBeInTheDocument();
    await fill(user, 'Bonds', '27.5');
    await fill(user, 'Cash', '0');
    expect(screen.getByText('Total: 90%')).toBeInTheDocument();

    const problem = 'Allocation must add up to 100%. Yours adds up to 90%.';
    await tapSave(user);
    expect(await screen.findByText(problem)).toBeInTheDocument();
    // The message goes away with the problem, not only at the next Save.
    await fill(user, 'Cash', '10');
    expect(screen.getByText('Total: 100%')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText(/^Allocation must add up/)).toBeNull();
    });
    expect((await saveAndLoad(user, onSaved)).accounts[0]?.allocation).toEqual({
      stocksBps: 6_250,
      bondsBps: 2_750,
      cashBps: 1_000,
    });
  });
});

describe('the EmployerMatch (EC-7)', () => {
  it('adds up to 3 tiers, and removes them down to 1', async () => {
    const { user, onSaved } = await openWithMatch();
    expect(button('Remove tier 1')).toBeNull();
    await fill(user, 'Tier 1 match rate', '100');
    await fill(user, 'Tier 1 share of pay', '3');
    await user.click(screen.getByRole('button', { name: 'Add another tier' }));
    expect(field('Tier 2 match rate')).toHaveFocus();
    await fill(user, 'Tier 2 match rate', '50');
    await fill(user, 'Tier 2 share of pay', '2');
    await user.click(screen.getByRole('button', { name: 'Add another tier' }));
    expect(button('Add another tier')).toBeNull();
    await fill(user, 'Tier 3 match rate', '25');
    await fill(user, 'Tier 3 share of pay', '1');

    await user.click(screen.getByRole('button', { name: 'Remove tier 2' }));
    expect(field('Tier 2 match rate')).toHaveValue('25');
    // The tapped button is gone, so focus goes to one that is always there now.
    expect(button('Add another tier')).toHaveFocus();
    const { accounts } = await saveAndLoad(user, onSaved);
    expect(accounts[0]?.employerMatch).toEqual({
      tiers: [
        { matchRateBps: 10_000, payShareBps: 300 },
        { matchRateBps: 2_500, payShareBps: 100 },
      ],
    });
  });

  it('cannot remove the last tier', async () => {
    const { user } = await openWithMatch();
    await user.click(screen.getByRole('button', { name: 'Add another tier' }));
    await user.click(screen.getByRole('button', { name: 'Remove tier 1' }));
    expect(button('Remove tier 1')).toBeNull();
    expect(field('Tier 1 match rate')).toBeInTheDocument();
  });

  it('refuses rates and shares outside their range, next to their tier', async () => {
    const { user, onSaved } = await openWithMatch();
    await fill(user, 'Tier 1 match rate', '201');
    await fill(user, 'Tier 1 share of pay', '0');
    await tapSave(user);
    await waitFor(() => {
      expect(field('Tier 1 match rate')).toHaveAccessibleDescription(
        'Enter a percentage from 0.01 to 200, like 50.',
      );
    });
    expect(field('Tier 1 share of pay')).toHaveAccessibleDescription(
      'Enter a percentage from 0.01 to 100, like 6.',
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('refuses shares that add up to more than 100%', async () => {
    const { user, onSaved } = await openWithMatch();
    await fill(user, 'Tier 1 match rate', '50');
    await fill(user, 'Tier 1 share of pay', '60');
    await user.click(screen.getByRole('button', { name: 'Add another tier' }));
    await fill(user, 'Tier 2 match rate', '50');
    await fill(user, 'Tier 2 share of pay', '41');
    await tapSave(user);
    expect(
      await screen.findByText("Match tiers can't cover more than 100% of pay."),
    ).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();

    await fill(user, 'Tier 2 share of pay', '40');
    await waitFor(() => {
      expect(screen.queryByText("Match tiers can't cover more than 100% of pay.")).toBeNull();
    });
    expect((await saveAndLoad(user, onSaved)).accounts[0]?.employerMatch?.tiers).toHaveLength(2);
  });

  it('"No match" removes the rule', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, {
      kind: 'edit',
      list: 'accounts',
      id: sampleIds.account401k,
    });
    expect(field('Tier 1 match rate')).toHaveValue('50');
    expect(field('Tier 1 share of pay')).toHaveValue('6');
    await user.click(choice('No match'));
    expect(screen.queryByRole('textbox', { name: 'Tier 1 match rate' })).toBeNull();
    const { accounts } = await saveAndLoad(user, onSaved);
    expect(accounts[0]).not.toHaveProperty('employerMatch');
    expect(accounts[0]?.earnerId).toBe(sampleIds.you);
  });
});

it('saves only one Account after two quick taps on Save (EC-11)', async () => {
  const { user, onSaved } = await openSheet(starterProfile, addAccount);
  await fillAccount(user, 'Savings');
  const save = screen.getByRole('button', { name: 'Save' });
  act(() => {
    save.click();
    save.click();
  });
  await waitFor(() => {
    expect(onSaved).toHaveBeenCalledTimes(2);
  });
  expect((await storedProfile()).accounts).toHaveLength(1);
});

describe('the Account form of a Scenario (AC-16)', () => {
  async function openForScenario(profile: FinancialProfile = starterProfile) {
    await profileRepository.save(profile);
    const onSaved = vi.fn<() => void>();
    render(
      <AccountForm forScenario profile={profile} onClose={() => undefined} onSaved={onSaved} />,
    );
    return { user: userEvent.setup(), onSaved };
  }

  it('asks for no balance', async () => {
    const { user } = await openForScenario();
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Add an account');
    await user.selectOptions(select('Type'), 'Roth IRA');
    expect(screen.queryByRole('textbox', { name: /Balance/ })).toBeNull();
    expect(group('How is it invested now?')).not.toBeNull();
    expect(
      screen.getByText(
        'It is also added to Your numbers with a balance of $0.00, so your future without changes stays the same.',
      ),
    ).toBeVisible();
  });

  it('counts a savings Account as all cash, without asking (EC-17)', async () => {
    const { user, onSaved } = await openForScenario();
    await user.selectOptions(select('Type'), 'Savings');
    expect(group('How is it invested now?')).toBeNull();
    expect(
      screen.getByText('Counted as all cash. You can change that in Your numbers.'),
    ).toBeVisible();
    await fill(user, 'Monthly contribution', '100');
    const profile = await saveAndLoad(user, onSaved);
    expect(profile.accounts).toMatchObject([
      {
        type: 'savings',
        balance: 0,
        monthlyContribution: 0,
        allocation: { stocksBps: 0, bondsBps: 0, cashBps: 10_000 },
      },
    ]);
  });

  it('saves a 401(k) with its EmployerMatch as one Account and one Change', async () => {
    const { user, onSaved } = await openForScenario();
    await user.selectOptions(select('Type'), '401(k)');
    await fill(user, 'Monthly contribution', '300');
    await user.click(choice('Mostly stocks'));
    await user.click(choice('My employer adds money'));
    await fill(user, 'Tier 1 match rate', '50');
    await fill(user, 'Tier 1 share of pay', '6');
    const profile = await saveAndLoad(user, onSaved);

    expect(profile.accounts).toMatchObject([
      { type: '401k', balance: 0, monthlyContribution: 0, earnerId: starterIds.you },
    ]);
    expect(profile.accounts[0]?.employerMatch?.tiers).toHaveLength(1);
    expect(profile.scenarios[0]?.changes).toEqual([
      expect.objectContaining({
        kind: 'contribution-amount',
        accountId: profile.accounts[0]?.id,
        fromPeriod: 0,
        monthlyContribution: 30_000,
      }),
    ]);
  });

  it.each(['0', ''])('refuses a contribution of "%s" (EC-2)', async (typed) => {
    const { user, onSaved } = await openForScenario();
    await user.selectOptions(select('Type'), 'Savings');
    await fill(user, 'Monthly contribution', typed);
    await tapSave(user);
    expect(await screen.findByText('Enter an amount above $0.')).toBeVisible();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('refuses a contribution above gross pay, with the message at the amount (AC-9)', async () => {
    const { user, onSaved } = await openForScenario();
    await user.selectOptions(select('Type'), '401(k)');
    await fill(user, 'Monthly contribution', '6000');
    await user.click(choice('Mostly stocks'));
    await tapSave(user);
    const message = await screen.findByText(/^That is more than gross pay allows:/);
    expect(field('Monthly contribution')).toHaveAccessibleDescription(
      new RegExp('That is more than gross pay allows:'),
    );
    expect(message).toBeVisible();
    expect(onSaved).not.toHaveBeenCalled();
    expect(await storedProfile()).toEqual(starterProfile);
  });
});
