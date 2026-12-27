import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { cents } from '@/engine/money';
import {
  afterSave,
  choice,
  field,
  fill,
  openSheet,
  resetItems,
  saveAndLoad,
  select,
  starterHousing,
  starterIds,
  starterProfile,
  storedProfile,
  tapSave,
} from '@/features/items/__fixtures__/openSheets';
import { graphOf, nodeIn } from '@/features/sankey/__fixtures__/goldenGraph';
import { sampleIds, sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import type { FinancialProfile } from '@/schemas/profile';

beforeEach(resetItems);

const addDebt = { kind: 'add', list: 'debts' } as const;
const QUESTION = 'Is this payment already in one of your housing expenses?';

const question = () => screen.queryByRole('group', { name: QUESTION });
const labelsOf = (role: 'textbox' | 'radio') =>
  screen.queryAllByRole(role).map((control) => {
    const name = control.getAttribute('aria-labelledby');
    return name
      ? document.getElementById(name)?.textContent
      : document.querySelector(`label[for="${control.id}"]`)?.textContent;
  });
const unallocatedOf = (profile: FinancialProfile) => nodeIn(graphOf(profile), 'unallocated').amount;

type User = Awaited<ReturnType<typeof openSheet>>['user'];

/** Types the mortgage of AC-12, up to the question about housing. */
async function fillMortgage(user: User, { balance = '200,000' } = {}) {
  await user.selectOptions(select('Type'), 'Mortgage');
  await fill(user, 'Balance in December 2026', balance);
  await fill(user, 'APR', '6');
  await user.click(choice('Months left'));
  await fill(user, 'Number of months', '360');
}

describe('the fields of a Debt (AC-4, AC-23)', () => {
  it('shows only the fields of the chosen type', async () => {
    const { user } = await openSheet(sampleProfile, addDebt);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Add debt');
    const always = ['Name', 'Balance in December 2026', 'APR'];
    expect(select('Type')).toHaveDisplayValue('Choose a type');
    expect(labelsOf('textbox')).toEqual(always);
    expect(labelsOf('radio')).toEqual([]);

    await user.selectOptions(select('Type'), 'Credit card');
    expect(field('Name')).toHaveAttribute('placeholder', 'Credit card');
    expect(labelsOf('radio')).toEqual(['Minimum payment', 'Fixed amount']);
    expect(labelsOf('textbox')).toEqual(always);
    await user.click(choice('Fixed amount'));
    expect(labelsOf('textbox')).toEqual([...always, 'Amount a month']);

    for (const type of ['Auto loan', 'Student loan']) {
      await user.selectOptions(select('Type'), type);
      expect(field('Name')).toHaveAttribute('placeholder', type);
      expect(labelsOf('radio')).toEqual(['Months left', 'Monthly payment']);
      expect(question()).toBeNull();
    }
    expect(labelsOf('textbox')).toEqual(always);
    await user.click(choice('Months left'));
    expect(labelsOf('textbox')).toEqual([...always, 'Number of months']);
    await user.click(choice('Monthly payment'));
    expect(labelsOf('textbox')).toEqual([...always, 'Amount a month']);
  });

  it('explains the fields', async () => {
    const { user } = await openSheet(sampleProfile, addDebt);
    expect(field('APR')).toHaveAccessibleDescription('The yearly interest rate on your statement.');
    await user.selectOptions(select('Type'), 'Credit card');
    expect(choice('Minimum payment')).toHaveAccessibleDescription(
      "Finxo estimates it: this month's interest plus 1% of the balance, at least $25.",
    );
    await user.selectOptions(select('Type'), 'Mortgage');
    expect(choice('Months left')).toHaveAccessibleDescription(
      'Finxo estimates the payment from it. 25 years is 300 months.',
    );
    expect(choice('Monthly payment')).toHaveAccessibleDescription(
      'Principal and interest only, without property tax or insurance.',
    );
  });

  it.each([
    ['Home loan', sampleIds.homeLoan],
    ['Credit card', sampleIds.creditCard],
  ])('opens %s with its values, and changes nothing without an edit (AC-6)', async (name, id) => {
    const { user, onSaved } = await openSheet(sampleProfile, { kind: 'edit', list: 'debts', id });
    expect(screen.getByRole('dialog')).toHaveAccessibleName(`Edit ${name}`);
    expect(field('Name')).toHaveValue(name);
    expect(await saveAndLoad(user, onSaved)).toEqual(sampleProfile);
  });

  it('shows a payment problem next to the payment (EC-4, EC-5)', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, addDebt);
    await fillMortgage(user);
    await user.selectOptions(select('Type'), 'Auto loan');
    await user.click(choice('Monthly payment'));
    await fill(user, 'Amount a month', '1000');
    await tapSave(user);
    await waitFor(() => {
      expect(field('Amount a month')).toHaveAccessibleDescription(
        "This payment doesn't cover the monthly interest.",
      );
    });

    await user.selectOptions(select('Type'), 'Credit card');
    await user.click(choice('Fixed amount'));
    await fill(user, 'Amount a month', '0');
    await tapSave(user);
    await waitFor(() => {
      expect(field('Amount a month')).toHaveAccessibleDescription('Amount must be more than zero.');
    });
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('accepts a card payment below the MinimumPayment (EC-5)', async () => {
    const { user, onSaved } = await openSheet(sampleProfile, addDebt);
    await user.selectOptions(select('Type'), 'Credit card');
    await fill(user, 'Balance in December 2026', '5000');
    await fill(user, 'APR', '24');
    await user.click(choice('Fixed amount'));
    await fill(user, 'Amount a month', '10');
    expect((await saveAndLoad(user, onSaved)).debts[2]).toMatchObject({
      name: 'Credit card',
      paymentPlan: { kind: 'fixed', monthlyPayment: 1_000 },
    });
  });
});

describe('a new mortgage and housing (AC-12, AC-13)', () => {
  it('needs an answer, with nothing selected', async () => {
    const { user, onSaved } = await openSheet(starterProfile, addDebt);
    await fillMortgage(user);
    const answers = within(question() ?? document.body).getAllByRole('radio');
    expect(answers).toHaveLength(2);
    expect(choice('Yes, in Housing ($1,500.50)')).not.toBeChecked();
    expect(choice("No, it's separate")).not.toBeChecked();
    await tapSave(user);
    await waitFor(() => {
      expect(question()).toHaveAccessibleDescription('Choose one.');
    });
    expect(onSaved).not.toHaveBeenCalled();
    expect(await storedProfile()).toEqual(starterProfile);
  });

  it('Yes: lowers Housing in the same Save, so Unallocated stays (H1)', async () => {
    const { user, onSaved } = await openSheet(starterProfile, addDebt);
    expect(unallocatedOf(starterProfile)).toBe(269_867);
    await fillMortgage(user);
    await user.click(choice('Yes, in Housing ($1,500.50)'));
    expect(screen.getByText('Housing changes from $1,500.50 to $301.40.')).toBeInTheDocument();

    const profile = await saveAndLoad(user, onSaved);
    expect(profile.debts).toMatchObject([
      { name: 'Mortgage', loanType: 'mortgage', balance: 20_000_000, aprBps: 600 },
    ]);
    expect(profile.expenses).toEqual([{ ...starterProfile.expenses[0], monthlyAmount: 30_140 }]);
    expect(unallocatedOf(profile)).toBe(269_867);
  });

  it('No: Housing stays', async () => {
    const { user, onSaved } = await openSheet(starterProfile, addDebt);
    await fillMortgage(user);
    await user.click(choice("No, it's separate"));
    expect(screen.queryByText(/^Housing changes from/)).toBeNull();
    const profile = await saveAndLoad(user, onSaved);
    expect(profile.expenses).toEqual(starterProfile.expenses);
    expect(unallocatedOf(profile)).toBe(149_957);
  });

  it('lowers Housing only once after two quick taps on Save (EC-11)', async () => {
    const { user, onSaved } = await openSheet(starterProfile, addDebt);
    // A payment of $119.91, so that a second time would show.
    await fillMortgage(user, { balance: '20,000' });
    await user.click(choice('Yes, in Housing ($1,500.50)'));
    const save = screen.getByRole('button', { name: 'Save' });
    act(() => {
      save.click();
      save.click();
    });
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(2);
    });
    const { debts, expenses } = await afterSave(onSaved);
    expect(debts).toHaveLength(1);
    expect(expenses[0]?.monthlyAmount).toBe(150_050 - 11_991);
  });

  it('says nothing about the change while the payment is not known yet', async () => {
    const { user } = await openSheet(starterProfile, addDebt);
    await fillMortgage(user);
    await user.click(choice('Yes, in Housing ($1,500.50)'));
    await fill(user, 'Number of months', '');
    expect(screen.queryByText(/^Housing changes from/)).toBeNull();
  });

  it('sets Housing to 0 when the payment is higher, and keeps it (EC-19, H3)', async () => {
    const { user, onSaved } = await openSheet(
      { ...starterProfile, expenses: [{ ...starterHousing, monthlyAmount: cents(100_000) }] },
      addDebt,
    );
    await fillMortgage(user);
    await user.click(choice('Yes, in Housing ($1,000.00)'));
    expect(screen.getByText('Housing changes from $1,000.00 to $0.00.')).toBeInTheDocument();
    const { expenses } = await saveAndLoad(user, onSaved);
    expect(expenses).toMatchObject([{ id: starterIds.housing, monthlyAmount: 0 }]);
  });

  it('lets the user pick one of several housing Expenses', async () => {
    const cabin = {
      ...starterHousing,
      id: testId(60),
      name: 'Cabin',
      monthlyAmount: cents(120_000),
    };
    const empty = { ...cabin, id: testId(61), name: 'Old rent', monthlyAmount: cents(0) };
    const { user, onSaved } = await openSheet(
      { ...starterProfile, expenses: [starterHousing, cabin, empty] },
      addDebt,
    );
    await fillMortgage(user);
    expect(within(question() ?? document.body).getAllByRole('radio')).toHaveLength(3);
    await user.click(choice('Yes, in Cabin ($1,200.00)'));
    expect(screen.getByText('Cabin changes from $1,200.00 to $0.90.')).toBeInTheDocument();
    expect((await saveAndLoad(user, onSaved)).expenses).toEqual([
      starterHousing,
      { ...cabin, monthlyAmount: 90 },
      empty,
    ]);
  });

  it('does not ask when housing is 0, or when editing', async () => {
    const { user } = await openSheet(
      { ...starterProfile, expenses: [{ ...starterHousing, monthlyAmount: cents(0) }] },
      addDebt,
    );
    await user.selectOptions(select('Type'), 'Mortgage');
    expect(question()).toBeNull();
  });

  it('does not ask when editing a mortgage', async () => {
    await openSheet(sampleProfile, { kind: 'edit', list: 'debts', id: sampleIds.homeLoan });
    expect(select('Type')).toHaveDisplayValue('Mortgage');
    expect(question()).toBeNull();
  });
});
