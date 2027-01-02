import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { db, PROFILE_KEY } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { cents } from '@/engine/money';
import { DebtScreen } from '@/features/debts/DebtScreen';
import { ScenarioScreen } from '@/features/scenarios/ScenarioScreen';
import { useProjectionStore } from '@/features/projections/projectionStore';
import { sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import type { ProjectionInput } from '@/schemas/projection';
import { runComparison } from '@/workers/runComparison';

// As the worker would, but at once.
vi.mock('@/workers/projectionClient', () => ({
  startComparison: (input: ProjectionInput) => ({
    result: Promise.resolve().then(() => runComparison(input)),
    cancel: () => undefined,
  }),
}));

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 27));
  await db.profiles.clear();
  useProjectionStore.setState(useProjectionStore.getInitialState());
});

afterEach(() => {
  vi.useRealTimers();
});

const [homeLoan, card] = sampleProfile.debts;
if (!homeLoan || !card) {
  throw new Error('The sample profile needs two Debts');
}

async function open(profile: FinancialProfile | undefined, debtId: string = homeLoan?.id ?? '') {
  if (profile) {
    await profileRepository.save(profile);
  }
  render(
    <MemoryRouter initialEntries={[`/debt/${debtId}`]}>
      <Routes>
        <Route path="/debt/:debtId" element={<DebtScreen />} />
        <Route path="/scenario" element={<ScenarioScreen />} />
        <Route path="/start" element={<p>The start form</p>} />
        <Route path="/numbers" element={<p>The numbers</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

/** The sample profile with these ExtraPayments on the card, and optionally a fixed payment. */
function cardProfile(extraPayments: readonly unknown[], fixed?: number) {
  return FinancialProfileSchema.parse({
    ...sampleProfile,
    debts: sampleProfile.debts.map((debt) =>
      debt.id === card?.id && fixed !== undefined
        ? { ...debt, paymentPlan: { kind: 'fixed', monthlyPayment: fixed } }
        : debt,
    ),
    scenarios: [
      {
        id: testId(400),
        name: 'My scenario',
        changes: extraPayments.map((extraPayment, index) => ({
          id: testId(401 + index),
          kind: 'extra-payment',
          debtId: card?.id,
          extraPayment,
        })),
      },
    ],
  });
}
const monthly = (amount: number) => ({ kind: 'recurring', amount, fromPeriod: 0 });

const rowsOf = (name: string) =>
  within(screen.getByRole('table', { name, hidden: true }))
    .getAllByRole('row', { hidden: true })
    .map((row) => [...row.children].map((cell) => cell.textContent));

const costs = () => screen.findByRole('table', { name: 'What this debt costs' });
const summary = async () => {
  await costs();
  return rowsOf('What this debt costs');
};
const text = () => document.body.textContent;

describe('DebtScreen: an amortized Debt (AC-24, AC-25, AC-29)', () => {
  it('shows D1 now and with the extra payment of the Scenario', async () => {
    await open(sampleProfile);
    expect(await summary()).toEqual([
      ['', 'Now', 'With extra'],
      ['Paid off in', 'November 2056', 'November 2047'],
      ['Estimated total interest', '$169,498', '$122,292'],
    ]);
    expect(screen.getByRole('heading', { level: 2, name: homeLoan.name })).toBeInTheDocument();
    expect(text()).toContain(
      'Of the first payment of $1,199.10, an estimated $1,000.00 is interest.',
    );
    expect(text()).toContain('From May 2036 on, more of each payment goes to what you owe');
    expect(text()).toContain('9 years sooner');
    expect(text()).toContain('An estimated $47,206 less interest');
    expect(text()).toContain('Interest is charged on what you still owe.');
    expect(text()).toContain('Prices rise 3% a year.');
    expect(text()).toContain('An estimate, based on the assumptions below.');
    expect(text()).toContain(
      'Loan papers show interest in nominal dollars. Switch to Nominal to compare.',
    );
  });

  it('changes the interest and the Assumptions in Nominal', async () => {
    const user = await open(sampleProfile);
    await costs();
    await user.click(screen.getByRole('radio', { name: 'Nominal' }));
    expect(rowsOf('What this debt costs').at(-1)).toEqual([
      'Estimated total interest',
      '$231,677',
      '$151,876',
    ]);
    expect(text()).not.toContain('Prices rise');
    expect(text()).not.toContain('Loan papers');
    expect(text()).toContain('An estimate, based on the assumptions below.');
  });

  it('has the payments of the chart as a table', async () => {
    await open(sampleProfile);
    await costs();
    const rows = rowsOf('Payments over time');
    expect(rows[0]).toEqual(['Month', 'Interest', 'Principal', 'Extra', 'Interest without extra']);
    expect(rows[1]).toEqual(['December 2026', '$998', '$199', '$200', '$998']);
    expect(rows.map((row) => row[0])).toContain('November 2047');
    expect(rows.at(-1)).toEqual(['November 2056', '$0', '$0', '$0', '$2']);
  });

  it('links back, with touch targets', async () => {
    await open(sampleProfile);
    await costs();
    expect(screen.getByRole('link', { name: 'See your month' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Try changes' })).toHaveAttribute('href', '/scenario');
    for (const link of screen.getAllByRole('link')) {
      expect(link).toHaveClass('min-h-11');
    }
    expect(screen.getByText('Show as a table')).toHaveClass('min-h-11');
  });
});

describe('DebtScreen: a card (AC-26)', () => {
  it('shows D2 for the minimum only and with extra', async () => {
    await open(cardProfile([monthly(5_000)]), card.id);
    expect(await summary()).toEqual([
      ['', 'Minimum only', 'With extra'],
      [
        'Paid off in',
        'May 2046, after 19 years and 6 months',
        'June 2032, after 5 years and 7 months',
      ],
      ['Estimated total interest', '$7,499', '$2,928'],
    ]);
    expect(text()).toContain(
      'At 24% APR, this balance grows like an investment working against you.',
    );
    expect(text()).toContain('plus 1% of the balance, at least $25.');
    expect(rowsOf('Balance over time')[0]).toEqual(['Month', 'Minimum only', 'With extra']);
  });

  it('shows three columns for D3, with its lump sum counted', async () => {
    const lumpSum = { kind: 'lump-sum', amount: 100_000, atPeriod: 11 };
    await open(cardProfile([monthly(5_000), lumpSum], 20_000), card.id);
    expect(await summary()).toEqual([
      ['', 'Minimum only', 'Now', 'With extra'],
      [
        'Paid off in',
        'May 2046, after 19 years and 6 months',
        'November 2029, after 3 years',
        'August 2028, after 1 year and 9 months',
      ],
      ['Estimated total interest', '$7,499', '$1,938', '$1,165'],
    ]);
  });

  it('says when a Debt is not paid off within 50 years (EC-7)', async () => {
    const huge = FinancialProfileSchema.parse({
      ...cardProfile([]),
      debts: [homeLoan, { ...card, balance: cents(100_000_000) }],
    });
    await open(huge, card.id);
    expect((await summary())[1]).toEqual(['Paid off in', 'Not paid off within 50 years']);
  });

  it('writes the name as plain text (EC-23)', async () => {
    const named = { ...card, name: '<b>Card</b>' };
    await open({ ...sampleProfile, debts: [homeLoan, named] }, card.id);
    expect(await screen.findByRole('heading', { name: '<b>Card</b>' })).toBeInTheDocument();
    expect(document.querySelector('b')).toBeNull();
  });
});

describe('DebtScreen: without figures', () => {
  it('says that nothing is owed (EC-9)', async () => {
    const paid = { ...homeLoan, balance: cents(0) };
    await open({ ...sampleProfile, debts: [paid, card], scenarios: [] });
    expect(await screen.findByText('Nothing is owed on this debt.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { hidden: true })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('goes to "Your numbers" for an unknown id (EC-10)', async () => {
    await open(sampleProfile, testId(999));
    expect(await screen.findByText('The numbers')).toBeInTheDocument();
  });

  it('sends a new user to /start', async () => {
    await open(undefined);
    expect(await screen.findByText('The start form')).toBeInTheDocument();
  });

  it('says that stored data cannot be read', async () => {
    await db.profiles.put({ startMonth: 'December' }, PROFILE_KEY);
    await open(undefined);
    expect(await screen.findByRole('alert')).toHaveTextContent("can't be read");
  });
});

const field = () => screen.findByRole('textbox', { name: 'Extra a month' });
const changesStored = async () => (await profileRepository.load())?.scenarios[0]?.changes;
const without: FinancialProfile = { ...sampleProfile, scenarios: [] };
const scenarioText = async () => {
  await screen.findByRole('heading', { name: 'Net worth' }, { timeout: 5_000 });
  return text();
};

describe('DebtScreen: the "Extra a month" field (AC-27, EC-11)', () => {
  it('changes payoff and interest while typing, and writes nothing', async () => {
    const user = await open(without);
    expect(await field()).toHaveValue('');
    expect(await summary()).toEqual([
      ['', 'Now'],
      ['Paid off in', 'November 2056'],
      ['Estimated total interest', '$169,498'],
    ]);
    await user.type(await field(), '200');
    await vi.waitFor(() => {
      expect(rowsOf('What this debt costs').slice(1)).toEqual([
        ['Paid off in', 'November 2056', 'November 2047'],
        ['Estimated total interest', '$169,498', '$122,292'],
      ]);
    });
    expect(await changesStored()).toBeUndefined();
  });

  it('shows the message for text that is no amount, and keeps the last figures', async () => {
    const user = await open(without);
    await user.type(await field(), '200');
    await user.type(await field(), 'x');
    expect(screen.getByText('Enter a dollar amount like 1,250 or 1250.50.')).toBeInTheDocument();
    expect(await field()).toHaveAttribute('aria-invalid', 'true');
    expect(rowsOf('What this debt costs')[1]?.[2]).toBe('November 2047');
    await user.click(screen.getByRole('button', { name: 'Add to my scenario' }));
    expect(await changesStored()).toBeUndefined();
  });

  it('asks for an amount above $0 before adding one (EC-2)', async () => {
    const user = await open(without);
    await user.click(await screen.findByRole('button', { name: 'Add to my scenario' }));
    expect(screen.getByText('Enter an amount above $0.')).toBeInTheDocument();
    expect(await changesStored()).toBeUndefined();
  });

  it("starts with the Scenario's monthly amount", async () => {
    await open(sampleProfile);
    expect(await field()).toHaveValue('200.00');
    expect(screen.queryByText(/^Also in your scenario/)).toBeNull();
  });

  it('lists the other ExtraPayments, and counts them', async () => {
    await open(cardProfile([{ kind: 'lump-sum', amount: 100_000, atPeriod: 3 }]), card.id);
    expect(await field()).toHaveValue('');
    expect(text()).toContain('Also in your scenario: $1,000.00 extra once, in March 2027');
    expect((await summary())[0]).toEqual(['', 'Minimum only', 'With extra']);
  });
});

describe('DebtScreen: saving the extra payment (AC-28, EC-12)', () => {
  it('adds it, and "Try changes" shows the same payoff and interest', async () => {
    const user = await open(without);
    await user.type(await field(), '200');
    await user.click(screen.getByRole('button', { name: 'Add to my scenario' }));
    expect(await scenarioText()).toContain(
      'With changes: Paid off in November 2047 · Estimated interest until then: $122,292',
    );
    expect(await changesStored()).toMatchObject([
      {
        kind: 'extra-payment',
        debtId: homeLoan.id,
        extraPayment: { kind: 'recurring', amount: 20_000, fromPeriod: 0 },
      },
    ]);
  });

  it('updates the one the field started with', async () => {
    const user = await open(sampleProfile);
    const before = await changesStored();
    await user.clear(await field());
    await user.type(await field(), '300');
    await user.click(screen.getByRole('button', { name: 'Update my scenario' }));
    await scenarioText();
    const after = await changesStored();
    expect(after).toHaveLength(before?.length ?? 0);
    expect(after?.map(({ id }) => id)).toEqual(before?.map(({ id }) => id));
    expect(after?.[0]).toMatchObject({ extraPayment: { amount: 30_000, fromPeriod: 0 } });
  });

  it.each(['', '0'])('removes it when the field is "%s"', async (value) => {
    const user = await open(sampleProfile);
    const before = await changesStored();
    await user.clear(await field());
    if (value) {
      await user.type(await field(), value);
    }
    await user.click(screen.getByRole('button', { name: 'Remove from my scenario' }));
    expect(await screen.findByRole('heading', { name: 'Try changes' })).toBeInTheDocument();
    expect(await changesStored()).toEqual(before?.slice(1));
  });
});

describe('DebtScreen: the estimate label without interest', () => {
  it('is there for a loan at 0% APR', async () => {
    const free = { ...homeLoan, aprBps: 0 as typeof homeLoan.aprBps };
    await open({ ...without, debts: [free, card] });
    await costs();
    expect(text()).toContain('An estimate, based on the assumptions below.');
  });
});

/** Two amounts that together are more than the engine can add up. */
const HUGE = 5_000_000_000_000_000;
const TOO_LARGE = 'That amount is too large to estimate.';

describe('DebtScreen: amounts that are too large (EC-21)', () => {
  const twice = cardProfile([monthly(HUGE), monthly(HUGE)]);

  it('says so, and keeps the field and the way back', async () => {
    await open(twice, card.id);
    expect(await screen.findByText(TOO_LARGE)).toBeInTheDocument();
    expect(screen.queryByRole('table', { hidden: true })).toBeNull();
    expect(screen.getByRole('link', { name: 'Try changes' })).toBeInTheDocument();
  });

  it("lets the user remove the field's amount, and shows the figures again", async () => {
    const user = await open(twice, card.id);
    await user.clear(await field());
    expect(await costs()).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove from my scenario' }));
    await screen.findByRole('heading', { name: 'Try changes' });
    expect(await changesStored()).toHaveLength(1);
  });

  it('offers no save while a typed amount is too large', async () => {
    const user = await open(
      cardProfile([{ kind: 'lump-sum', amount: HUGE, atPeriod: 0 }]),
      card.id,
    );
    await user.type(await field(), '50,000,000,000,000');
    expect(await screen.findByText(TOO_LARGE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /my scenario$/ })).toBeNull();
  });
});
