import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createBackup, readBackup } from '@/db/backup';
import { db, PROFILE_KEY } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import {
  removeBrowserStorage,
  stubBrowserStorage,
} from '@/features/backup/__fixtures__/browserStorage';
import { BackupScreen } from '@/features/backup/BackupScreen';
import { downloadFile } from '@/lib/downloadFile';
import { sampleProfile } from '@/schemas/__fixtures__/profile';

vi.mock('@/lib/downloadFile', () => ({ downloadFile: vi.fn() }));

beforeEach(async () => {
  await db.profiles.clear();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
  removeBrowserStorage();
});

function renderScreen() {
  render(
    <MemoryRouter initialEntries={['/backup']}>
      <Routes>
        <Route path="/backup" element={<BackupScreen />} />
        <Route path="*" element={<p>Another screen</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const heading = () => screen.findByRole('heading', { name: 'Backup and restore' });
const linkTo = (name: string) => screen.queryByRole('link', { name })?.getAttribute('href');

describe('BackupScreen (spec 009)', () => {
  it('has its heading and the links to the other screens (AC-1)', async () => {
    await profileRepository.save(sampleProfile);
    renderScreen();

    expect(await heading()).toBeInTheDocument();
    expect(linkTo('Your numbers')).toBe('/numbers');
    expect(linkTo('See your month')).toBe('/');
    expect(linkTo('Start with rough numbers')).toBeUndefined();
  });

  it('stays without a profile, and leads to the quick start (AC-3)', async () => {
    renderScreen();

    expect(await heading()).toBeInTheDocument();
    expect(linkTo('Start with rough numbers')).toBe('/start');
    expect(linkTo('Your numbers')).toBeUndefined();
    expect(linkTo('See your month')).toBeUndefined();
    expect(screen.queryByText('Another screen')).toBeNull();
  });

  it('says that the stored data cannot be read, and leaves it as it is (AC-4)', async () => {
    const unreadable = { startMonth: 'December' };
    await db.profiles.put(unreadable, PROFILE_KEY);
    renderScreen();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "The numbers saved on this device can't be read. Nothing was changed or deleted.",
    );
    expect(await heading()).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    await expect(db.profiles.get(PROFILE_KEY)).resolves.toEqual(unreadable);
  });
});

describe('Save a backup (spec 009)', () => {
  const now = new Date(2026, 11, 27, 14, 30);
  const name = 'finxo-backup-2026-12-27.json';
  const created = `Created ${name}. Check that it's in your downloads.`;

  const section = () => screen.findByRole('region', { name: 'Save a backup' });

  async function open() {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    await profileRepository.save(sampleProfile);
    renderScreen();
    const region = await section();
    return {
      user: userEvent.setup(),
      button: () => within(region).getByRole('button', { name: 'Download backup' }),
      status: () => within(region).getByRole('status'),
      region,
    };
  }

  it('says that the file is not encrypted before the button (AC-6)', async () => {
    const { region, button, status } = await open();

    const warning = within(region).getByText(
      "The file isn't encrypted. Anyone who opens it can read your finances.",
    );
    expect(warning.compareDocumentPosition(button())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(region).toHaveTextContent(
      'A file with everything you entered. Keep it somewhere safe: you can restore it on this or another device.',
    );
    expect(status()).toBeEmptyDOMElement();
  });

  it('downloads the stored profile as a Backup, and names the file (AC-5, AC-6)', async () => {
    const { user, button, status } = await open();

    await user.click(button());

    expect(downloadFile).toHaveBeenCalledExactlyOnceWith(
      createBackup(sampleProfile, now),
      name,
      'application/json',
    );
    const text = vi.mocked(downloadFile).mock.calls[0]?.[0] ?? '';
    await expect(readBackup(new Blob([text]))).resolves.toMatchObject({
      ok: true,
      profile: sampleProfile,
    });
    expect(status()).toHaveTextContent(created);
  });

  it('downloads again on a second tap, with the same name (EC-10)', async () => {
    const { user, button, status } = await open();

    await user.click(button());
    await user.click(button());

    expect(vi.mocked(downloadFile).mock.calls.map((call) => call[1])).toEqual([name, name]);
    expect(status()).toHaveTextContent(created);
  });

  it('asks the browser once per tap, after the download (AC-18, AC-20)', async () => {
    const storage = stubBrowserStorage({ granted: true });
    const { user, button } = await open();
    expect(storage.persist).not.toHaveBeenCalled();

    await user.click(button());

    expect(await screen.findByText(/^Your browser agreed to keep/)).toBeInTheDocument();
    expect(storage.persist).toHaveBeenCalledOnce();
    expect(vi.mocked(downloadFile).mock.invocationCallOrder[0]).toBeLessThan(
      storage.persist.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it.each([
    ['without a profile', undefined],
    ['with unreadable data', { startMonth: 'December' }],
  ])('is not offered %s (AC-3, AC-4)', async (_, row) => {
    if (row) {
      await db.profiles.put(row, PROFILE_KEY);
    }
    renderScreen();
    await screen.findByRole('region', { name: 'Storage on this device' });

    expect(screen.queryByRole('region', { name: 'Save a backup' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Download backup' })).toBeNull();
  });
});
