import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { db, PROFILE_KEY } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { useItemsStore } from '@/features/items/itemsStore';
import { useProjectionStore } from '@/features/projections/projectionStore';
import { ScenarioScreen } from '@/features/scenarios/ScenarioScreen';
import { useScenarioStore } from '@/features/scenarios/scenarioStore';
import { sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import type { ProjectionInput } from '@/schemas/projection';
import { startComparison } from '@/workers/projectionClient';
import { runComparison, type ComparisonResult } from '@/workers/runComparison';

vi.mock('@/workers/projectionClient', () => ({ startComparison: vi.fn() }));

/** As the worker would, but at once. */
const runNow = (input: ProjectionInput) => ({
  result: Promise.resolve().then(() => runComparison(input)),
  cancel: () => undefined,
});

/** A run that never finishes. */
const runForever = () => ({
  result: new Promise<ComparisonResult>(() => undefined),
  cancel: () => undefined,
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 27));
  await db.profiles.clear();
  useProjectionStore.setState(useProjectionStore.getInitialState());
  useItemsStore.setState(useItemsStore.getInitialState());
  useScenarioStore.setState(useScenarioStore.getInitialState());
  vi.mocked(startComparison).mockReset();
  vi.mocked(startComparison).mockImplementation(runNow);
});

afterEach(() => {
  vi.useRealTimers();
});

async function open(profile?: FinancialProfile) {
  if (profile) {
    await profileRepository.save(profile);
  }
  render(
    <MemoryRouter initialEntries={['/scenario']}>
      <Routes>
        <Route path="/scenario" element={<ScenarioScreen />} />
        <Route path="/start" element={<p>The start form</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

const withoutChanges: FinancialProfile = { ...sampleProfile, scenarios: [] };

/** A contribution before tax that is more than the gross pay of $8,000. */
const overGrossPay = (monthlyContribution: number) =>
  FinancialProfileSchema.parse({
    ...sampleProfile,
    scenarios: [
      {
        id: testId(400),
        name: 'My scenario',
        changes: [
          {
            id: testId(401),
            kind: 'contribution-amount',
            accountId: sampleProfile.accounts[0]?.id,
            fromPeriod: 1,
            monthlyContribution,
          },
        ],
      },
    ],
  });

const heading = (name: string, level: number) => screen.findByRole('heading', { name, level });
// A real Comparison of 1,000 markets can take longer than the default wait of 1 second.
const netWorth = () =>
  screen.findByRole('heading', { name: 'Net worth', level: 4 }, { timeout: 5_000 });
const noChanges = 'No changes yet. Add one to see how it could play out.';

describe('ScenarioScreen', () => {
  it('sends a new user to /start (AC-12)', async () => {
    await open();
    expect(await screen.findByText('The start form')).toBeInTheDocument();
  });

  it('says that stored data cannot be read (EC-21)', async () => {
    await db.profiles.put({ startMonth: 'December' }, PROFILE_KEY);
    await open();
    expect(await screen.findByRole('alert')).toHaveTextContent("can't be read");
  });

  it('links to the three other screens (AC-12)', async () => {
    await open(sampleProfile);
    await heading('Try changes', 2);
    for (const [name, href] of [
      ['See your month', '/'],
      ['Your numbers', '/numbers'],
      ['See your future', '/projection'],
    ] as const) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
      expect(screen.getByRole('link', { name })).toHaveClass('min-h-11');
    }
  });

  it('shows no Comparison without Changes (AC-23)', async () => {
    await open(withoutChanges);
    expect(await screen.findByText(noChanges)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Compared with changing nothing' })).toBeNull();
    expect(startComparison).not.toHaveBeenCalled();
  });

  it('asks for the birth year first, and then compares (AC-23)', async () => {
    const user = await open(
      FinancialProfileSchema.parse({ ...sampleProfile, birthYear: undefined }),
    );
    await user.type(await screen.findByRole('textbox', { name: 'Birth year' }), '1986');
    expect(startComparison).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Show my future' }));
    expect(await netWorth()).toBeInTheDocument();
  });

  it('asks for a later target age once it is reached (EC-21)', async () => {
    const user = await open({ ...sampleProfile, birthYear: 1958 });
    await user.click(await screen.findByRole('button', { name: 'Choose a target age' }));
    expect(await screen.findByRole('dialog', { name: 'Assumptions' })).toBeInTheDocument();
    expect(startComparison).not.toHaveBeenCalled();
  });

  it('offers to update old balances (EC-21)', async () => {
    vi.setSystemTime(new Date(2027, 2, 1));
    const user = await open(sampleProfile);
    expect(await screen.findByText('Your balances are from December 2026.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Update balances' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('shows the Changes, "Estimating…", then every part and the Assumptions', async () => {
    vi.mocked(startComparison).mockImplementation(runForever);
    await open(sampleProfile);
    expect(await screen.findByText('Estimating…')).toBeInTheDocument();
    expect(await heading('Your changes', 3)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Compared with changing nothing' })).toBeVisible();
    expect(
      screen.getByText(
        "An estimate, not a promise. Both sides use the same 1,000 simulated markets built from US history since 1928. Past returns don't predict future ones, and US markets did better than most.",
      ),
    ).toBeInTheDocument();
  });

  it('shows every part of the Comparison of C1 (AC-17 to AC-20, AC-22)', async () => {
    const user = await open(sampleProfile);
    await netWorth();
    for (const name of ['Debts', 'Equity', 'Accounts']) {
      expect(screen.getByRole('heading', { name, level: 4 })).toBeInTheDocument();
    }
    expect(
      screen.getByText(
        'Once every change has started, an estimated $167.00 a month less is left over, in December 2026 dollars.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        '$150.00 a month more goes in before tax, and take-home pay falls by an estimated $117.00.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Extra payments keep their dollar amount. New expense and contribution amounts rise like the ones they replace.',
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Nominal' }));
    expect(document.body.textContent).toContain('$5,554,208');
    expect(startComparison).toHaveBeenCalledOnce();
  });

  it('keeps the old result with "Updating…" after a Save, then shows the new one (AC-11)', async () => {
    await open(sampleProfile);
    await netWorth();
    vi.mocked(startComparison).mockImplementation(runForever);
    await act(async () => {
      await profileRepository.save({
        ...sampleProfile,
        debts: sampleProfile.debts.map((debt) => ({ ...debt, name: `New ${debt.name}` })),
      });
    });
    expect(await screen.findByText('Updating…')).toBeInTheDocument();
    const debts = screen.getByRole('list', { name: 'Debts' });
    expect(within(debts).getByRole('link', { name: 'Home loan' })).toBeInTheDocument();
    vi.mocked(startComparison).mockImplementation(runNow);
    await act(async () => {
      await profileRepository.save(withoutChanges);
    });
    expect(await screen.findByText(noChanges)).toBeInTheDocument();
  });

  it('says why it cannot compare above gross pay, and comes back once it fits (AC-10)', async () => {
    await open(overGrossPay(900_000));
    expect(
      await screen.findByText(
        /^From January 2027, contributions before tax and benefit premiums add up to/,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Compared with changing nothing' })).toBeNull();
    expect(screen.getByRole('button', { name: /from January 2027/ })).toBeInTheDocument();
    expect(startComparison).not.toHaveBeenCalled();
    await act(async () => {
      await profileRepository.save(overGrossPay(60_000));
    });
    expect(await netWorth()).toBeInTheDocument();
  });

  it('offers "Try again" after a failure (EC-21)', async () => {
    vi.mocked(startComparison).mockImplementationOnce(() => ({
      result: Promise.reject(new Error('crashed')),
      cancel: () => undefined,
    }));
    const user = await open(sampleProfile);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not estimate. Please try again.',
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await netWorth()).toBeInTheDocument();
  });

  it('says that an amount is too large (EC-21)', async () => {
    vi.mocked(startComparison).mockImplementation(() => ({
      result: Promise.resolve({ ok: false, reason: 'too-large' }),
      cancel: () => undefined,
    }));
    await open(sampleProfile);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That amount is too large to estimate.',
    );
  });
});

describe('ScenarioScreen: amounts that are too large (EC-21)', () => {
  const huge = (n: number, fields: object) => ({ id: testId(n), ...fields });
  const withChanges = (changes: readonly unknown[]) =>
    FinancialProfileSchema.parse({
      ...sampleProfile,
      scenarios: [{ id: testId(400), name: 'My scenario', changes }],
    });
  const TOO_LARGE = 'That amount is too large to estimate.';

  it('keeps the Changes removable with extra payments that are too large', async () => {
    const extra = {
      kind: 'extra-payment',
      debtId: sampleProfile.debts[1]?.id,
      extraPayment: { kind: 'recurring', amount: 5_000_000_000_000_000, fromPeriod: 0 },
    };
    const user = await open(withChanges([huge(401, extra), huge(402, extra)]));
    expect((await screen.findByRole('alert')).textContent).toContain(TOO_LARGE);
    const [first] = screen.getAllByRole('button', { name: /extra a month/ });
    if (!first) {
      throw new Error('No row');
    }
    await user.click(first);
    await user.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(await netWorth()).toBeInTheDocument();
  });

  it('keeps the Changes listed with contributions that are too large', async () => {
    const contribution = (index: number) => ({
      kind: 'contribution-amount',
      accountId: sampleProfile.accounts[index]?.id,
      fromPeriod: 0,
      monthlyContribution: 5_000_000_000_000_000,
    });
    await open(withChanges([huge(401, contribution(0)), huge(402, contribution(1))]));
    expect(await screen.findByRole('alert')).toHaveTextContent(TOO_LARGE);
    expect(screen.getAllByRole('button', { name: /from December 2026/ })).toHaveLength(2);
    expect(startComparison).not.toHaveBeenCalled();
  });
});
