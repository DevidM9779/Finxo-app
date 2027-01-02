import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { App, AppRoutes } from '@/app/App';
import { db, PROFILE_KEY } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { sampleProfile } from '@/schemas/__fixtures__/profile';

beforeEach(async () => {
  await db.profiles.clear();
});

function openAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

const sankeyHeading = () => screen.findByRole('heading', { name: 'Your money each month' });
const numbersHeading = () => screen.findByRole('heading', { name: 'Your numbers' });
const incomeField = () => screen.findByLabelText('Gross monthly income');

describe('App', () => {
  it('renders the Finxo placeholder heading', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Finxo' })).toBeInTheDocument();
  });
});

describe('AppRoutes (AC-13)', () => {
  it('sends a new user from / to the form, but only once it is sure there is no profile (EC-21)', async () => {
    openAt('/');
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(await incomeField()).toHaveValue('');
  });

  it('shows the Sankey at / when a profile is saved', async () => {
    await profileRepository.save(sampleProfile);
    openAt('/');
    expect(await sankeyHeading()).toBeInTheDocument();
    expect(screen.queryByLabelText('Gross monthly income')).toBeNull();
  });

  it('shows the filled form at /start when a profile is saved', async () => {
    await profileRepository.save(sampleProfile);
    openAt('/start');
    expect(await incomeField()).toHaveValue('8000.00');
  });

  it('shows "Your numbers" at /numbers when a profile is saved (spec 006, AC-3)', async () => {
    await profileRepository.save(sampleProfile);
    openAt('/numbers');
    expect(await numbersHeading()).toBeInTheDocument();
  });

  it('sends a new user from /numbers to the form (spec 006, AC-3)', async () => {
    openAt('/numbers');
    expect(await incomeField()).toHaveValue('');
  });

  it('links the Sankey and "Your numbers" to each other (spec 006, AC-3)', async () => {
    const user = userEvent.setup();
    await profileRepository.save(sampleProfile);
    openAt('/');
    await user.click(await screen.findByRole('link', { name: 'Your numbers' }));
    expect(await numbersHeading()).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'See your month' }));
    expect(await sankeyHeading()).toBeInTheDocument();
  });

  it.each(['/', '/numbers'])(
    'links %s to the Projection, which links back (spec 007, AC-16)',
    async (path) => {
      const user = userEvent.setup();
      await profileRepository.save(sampleProfile);
      openAt(path);
      await user.click(await screen.findByRole('link', { name: 'See your future' }));
      expect(
        await screen.findByRole('heading', { name: 'Your future if nothing changes' }),
      ).toBeInTheDocument();
      await user.click(screen.getByRole('link', { name: 'See your month' }));
      expect(await sankeyHeading()).toBeInTheDocument();
    },
  );

  it.each(['/', '/numbers', '/projection'])(
    'links %s to "Try changes", which links back (spec 008, AC-12)',
    async (path) => {
      const user = userEvent.setup();
      await profileRepository.save(sampleProfile);
      openAt(path);
      await user.click(await screen.findByRole('link', { name: 'Try changes' }));
      expect(await screen.findByRole('heading', { name: 'Try changes' })).toBeInTheDocument();
      await user.click(screen.getByRole('link', { name: 'See your month' }));
      expect(await sankeyHeading()).toBeInTheDocument();
    },
  );

  it('sends a new user from /scenario to the form (spec 008, AC-12)', async () => {
    openAt('/scenario');
    expect(await incomeField()).toHaveValue('');
  });

  it.each([true, false])(
    'shows "Backup and restore" at /backup, with a profile saved: %s (spec 009, AC-1, AC-3)',
    async (isSaved) => {
      if (isSaved) {
        await profileRepository.save(sampleProfile);
      }
      openAt('/backup');
      expect(
        await screen.findByRole('heading', { name: 'Backup and restore' }),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText('Gross monthly income')).toBeNull();
    },
  );

  it('sends an unknown URL to / (EC-20)', async () => {
    await profileRepository.save(sampleProfile);
    openAt('/no/such/page');
    expect(await sankeyHeading()).toBeInTheDocument();
  });

  it.each(['/', '/start', '/numbers', '/projection', '/scenario'])(
    'says so at %s when the stored data cannot be read (EC-9)',
    async (path) => {
      await db.profiles.put({ startMonth: 'December' }, PROFILE_KEY);
      openAt(path);
      expect(await screen.findByRole('alert')).toHaveTextContent(
        "The numbers saved on this device can't be read. Nothing was changed or deleted.",
      );
    },
  );

  it.each(['/', '/start', '/numbers', '/projection', '/scenario', '/debt/x'])(
    'offers a Restore at %s when the stored data cannot be read (spec 009, AC-2)',
    async (path) => {
      const user = userEvent.setup();
      await db.profiles.put({ startMonth: 'December' }, PROFILE_KEY);
      openAt(path);
      await user.click(await screen.findByRole('link', { name: 'Restore a backup' }));
      expect(
        await screen.findByRole('heading', { name: 'Backup and restore' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Restore a backup' })).toBeNull();
    },
  );

  it('goes from the form to the Sankey with the amounts of AC-14', async () => {
    const user = userEvent.setup();
    openAt('/');
    await user.type(await incomeField(), '5,000');
    await user.type(screen.getByLabelText('Monthly housing'), '1500.50');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await sankeyHeading();
    for (const name of [
      'Gross pay, $5,000.00 a month',
      'Federal tax, $418.33 a month',
      'Social Security, $310.00 a month',
      'Medicare, $72.50 a month',
      'Take-home pay, $4,199.17 a month',
      'Housing, $1,500.50 a month',
      'Unallocated, $2,698.67 a month',
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });
});
