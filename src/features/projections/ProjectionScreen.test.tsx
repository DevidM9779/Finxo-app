import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { db, PROFILE_KEY } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { cents } from '@/engine/money';
import { useItemsStore } from '@/features/items/itemsStore';
import { ProjectionScreen } from '@/features/projections/ProjectionScreen';
import { useProjectionStore } from '@/features/projections/projectionStore';
import { sampleProfile, testId } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';
import type { ProjectionInput } from '@/schemas/projection';
import { startProjection } from '@/workers/projectionClient';
import { runProjection, type ProjectionResult } from '@/workers/runProjection';

vi.mock('@/workers/projectionClient', () => ({ startProjection: vi.fn() }));

/** As the worker would, but at once. */
const runNow = (input: ProjectionInput) => ({
  result: Promise.resolve().then(() => runProjection(input)),
  cancel: () => undefined,
});

/** A run that never finishes. */
const runForever = () => ({
  result: new Promise<ProjectionResult>(() => undefined),
  cancel: () => undefined,
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 27));
  await db.profiles.clear();
  useProjectionStore.setState(useProjectionStore.getInitialState());
  useItemsStore.setState(useItemsStore.getInitialState());
  vi.mocked(startProjection).mockImplementation(runNow);
});

afterEach(() => {
  vi.useRealTimers();
});

async function open(profile?: FinancialProfile) {
  if (profile) {
    await profileRepository.save(profile);
  }
  render(
    <MemoryRouter initialEntries={['/projection']}>
      <Routes>
        <Route path="/projection" element={<ProjectionScreen />} />
        <Route path="/start" element={<p>The start form</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

const section = (name: string) => screen.findByRole('heading', { name, level: 3 });
const sections = () =>
  screen.queryAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);

describe('ProjectionScreen', () => {
  it('says "Loading…" until the profile is read (EC-19)', async () => {
    const opened = open();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    await opened;
    expect(await screen.findByText('The start form')).toBeInTheDocument();
  });

  it('shows item names as plain text, also in tables (EC-21)', async () => {
    const markup = (name: string) => `<b>${name}</b>`;
    await open({
      ...sampleProfile,
      debts: sampleProfile.debts.map((debt) => ({ ...debt, name: markup(debt.name) })),
      accounts: sampleProfile.accounts.map((item) => ({ ...item, name: markup(item.name) })),
      assets: sampleProfile.assets.map((asset) => ({ ...asset, name: markup(asset.name) })),
    });
    await section('Net worth');
    expect(screen.getByText('<b>Home loan</b>')).toBeInTheDocument();
    expect(screen.getByText('<b>401(k)</b>')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '<b>Home</b>' })).toBeInTheDocument();
    expect(screen.getByText('Equity in <b>Home</b> over time')).toBeInTheDocument();
    expect(document.querySelector('b')).toBeNull();
  });

  it('sends a new user to /start (AC-16)', async () => {
    await open();
    expect(await screen.findByText('The start form')).toBeInTheDocument();
  });

  it('says that stored data cannot be read (EC-19)', async () => {
    await db.profiles.put({ startMonth: 'December' }, PROFILE_KEY);
    await open();
    expect(await screen.findByRole('alert')).toHaveTextContent("can't be read");
  });

  it('shows only the form while the birth year is missing (AC-17)', async () => {
    await open(FinancialProfileSchema.parse({ ...sampleProfile, birthYear: undefined }));
    expect(await screen.findByRole('textbox', { name: 'Birth year' })).toBeInTheDocument();
    expect(sections()).toEqual([]);
    expect(startProjection).not.toHaveBeenCalled();
  });

  it('shows the Projection once the birth year is saved (AC-17)', async () => {
    const user = await open(
      FinancialProfileSchema.parse({ ...sampleProfile, birthYear: undefined }),
    );
    await user.type(await screen.findByRole('textbox', { name: 'Birth year' }), '1986');
    await user.click(screen.getByRole('button', { name: 'Show my future' }));
    expect(await section('Net worth')).toBeInTheDocument();
  });

  it('asks for a later target age once it is reached, and opens the Assumptions (EC-1)', async () => {
    const user = await open({ ...sampleProfile, birthYear: 1958 });
    expect(
      await screen.findByText(
        "You've reached your target age of 67. Choose a later one to see a projection.",
      ),
    ).toBeInTheDocument();
    expect(startProjection).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Choose a target age' }));
    expect(await screen.findByRole('dialog', { name: 'Assumptions' })).toBeInTheDocument();
  });

  it('shows "Estimating…", then every section, and links to both screens (AC-16)', async () => {
    await open(sampleProfile);
    expect(
      await screen.findByRole('heading', { name: 'Your future if nothing changes' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See your month' })).toHaveAttribute('href', '/');
    expect(screen.getAllByRole('link', { name: 'Your numbers' })[0]).toHaveAttribute(
      'href',
      '/numbers',
    );
    expect(await section('Net worth')).toBeInTheDocument();
    expect(sections()).toEqual(['Net worth', 'Debts', 'Equity', 'Accounts', 'Assumptions']);
    expect(
      screen.getByText(
        "An estimate, not a promise. It is based on 1,000 simulated markets built from US history since 1928. Past returns don't predict future ones, and US markets did better than most.",
      ),
    ).toBeInTheDocument();
  });

  it('says "Estimating…" until the first result (EC-19)', async () => {
    vi.mocked(startProjection).mockImplementation(runForever);
    await open(sampleProfile);
    expect(await screen.findByText('Estimating…')).toBeInTheDocument();
  });

  it('keeps the old Projection with "Updating…" while the profile changes (EC-15)', async () => {
    await open(sampleProfile);
    await section('Net worth');
    vi.mocked(startProjection).mockImplementation(runForever);
    await act(async () => {
      await profileRepository.save({
        ...sampleProfile,
        debts: sampleProfile.debts.map((debt) => ({ ...debt, name: `New ${debt.name}` })),
      });
    });
    expect(await screen.findByText('Updating…')).toBeInTheDocument();
    expect(screen.getByText('Home loan')).toBeInTheDocument();
    expect(screen.queryByText('New Home loan')).not.toBeInTheDocument();
  });

  it('offers "Try again" after a failure (EC-14)', async () => {
    vi.mocked(startProjection).mockImplementationOnce(() => ({
      result: Promise.reject(new Error('crashed')),
      cancel: () => undefined,
    }));
    const user = await open(sampleProfile);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not estimate. Please try again.',
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await section('Net worth')).toBeInTheDocument();
  });

  it('says that an amount is too large, and links to "Your numbers" (EC-13)', async () => {
    const marketValue = cents(Number.MAX_SAFE_INTEGER);
    await open({
      ...sampleProfile,
      assets: [
        { id: testId(11), name: 'Home', marketValue },
        { id: testId(12), name: 'Car', marketValue },
      ],
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That amount is too large to estimate.',
    );
    expect(screen.getAllByRole('link', { name: 'Your numbers' }).length).toBeGreaterThan(0);
  });

  it('offers to update old balances, and opens their sheet (EC-18)', async () => {
    vi.setSystemTime(new Date(2027, 2, 1));
    const user = await open(sampleProfile);
    expect(await screen.findByText('Your balances are from December 2026.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Update balances' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('runs again after the Assumptions are saved (AC-25)', async () => {
    const user = await open(sampleProfile);
    await section('Net worth');
    await user.click(screen.getByRole('button', { name: 'Change' }));
    const age = await screen.findByRole('textbox', { name: 'Target age' });
    await user.clear(age);
    await user.type(age, '60');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('By the end of 2046, the year you turn 60')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
