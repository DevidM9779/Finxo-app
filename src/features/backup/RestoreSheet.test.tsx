import { screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createBackup } from '@/db/backup';
import { db, PROFILE_KEY } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { cents } from '@/engine/money';
import { backupFile, EXPORTED_AT } from '@/features/backup/__fixtures__/backupFiles';
import {
  removeBrowserStorage,
  stubBrowserStorage,
} from '@/features/backup/__fixtures__/browserStorage';
import {
  chooseButton,
  fileInput,
  openBackupScreen,
} from '@/features/backup/__fixtures__/restoreScreen';
import { downloadFile } from '@/lib/downloadFile';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

/** What is stored before each Restore. */
const stored: FinancialProfile = { ...sampleProfile, startMonth: '2026-11', otherIncomes: [] };

const RESTORED = /^Restored your backup from December 24, 2026 at 6:30\sPM\.$/;
const FAILED = 'Could not restore this backup. Nothing was changed. Please try again.';

vi.mock('@/lib/downloadFile', () => ({ downloadFile: vi.fn() }));

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv('TZ', 'UTC');
  await db.profiles.clear();
  await profileRepository.save(stored);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  removeBrowserStorage();
});

/** Chooses a Backup of `profile`, and waits for the confirmation. */
async function choose(user: UserEvent, profile: FinancialProfile) {
  await user.upload(fileInput(), backupFile(profile));
  return within(await screen.findByRole('dialog'));
}

async function openWith(profile: FinancialProfile = sampleProfile) {
  const user = await openBackupScreen();
  return { user, sheet: await choose(user, profile) };
}

const replace = () => screen.getByRole('button', { name: 'Replace my numbers' });
const keep = () => screen.getByRole('button', { name: 'Keep my numbers' });
const load = () => profileRepository.load();

describe('Restore a backup: the confirmation (spec 009)', () => {
  it('shows the date, the month, the contents and the warning (AC-10)', async () => {
    const { sheet } = await openWith();

    expect(screen.getByRole('dialog')).toHaveAccessibleName('Replace your numbers?');
    expect(
      sheet.getByText(
        /^Backup from December 24, 2026 at 6:30\sPM, with balances from December 2026\.$/,
      ),
    ).toBeInTheDocument();
    expect(
      sheet.getByText(
        'It contains 1 earner, 1 other income, 3 expenses, 2 debts, 3 accounts, 2 assets, and 3 changes.',
      ),
    ).toBeInTheDocument();
    expect(
      sheet.getByText(
        "This replaces everything in Finxo on this device, including your scenario. You can't undo it.",
      ),
    ).toBeInTheDocument();
    expect(sheet.queryByText(/simulation runs/)).toBeNull();
  });

  it('says that the simulation runs were lowered (AC-11)', async () => {
    const assumptions = { ...sampleProfile.assumptions, runs: 5_000 };
    const { sheet } = await openWith({ ...sampleProfile, assumptions });

    expect(
      sheet.getByText(
        'This backup used 5,000 simulation runs. Finxo lowers it to 1,000 to keep the app fast.',
      ),
    ).toBeInTheDocument();
  });
});

describe('Restore a backup: replacing the numbers (spec 009)', () => {
  it('stores the Backup, closes, and names its date (AC-12, AC-7)', async () => {
    const { user } = await openWith();

    await user.click(replace());

    expect(await screen.findByText(RESTORED)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    await expect(load()).resolves.toEqual(sampleProfile);
    await expect(db.profiles.count()).resolves.toBe(1);
  });

  it('writes once on a double tap (EC-3)', async () => {
    const { user } = await openWith();
    const save = vi.spyOn(profileRepository, 'save');

    await user.dblClick(replace());

    await screen.findByText(RESTORED);
    expect(save).toHaveBeenCalledOnce();
  });

  it.each(['Keep my numbers', 'Close'])('writes nothing after "%s" (AC-13)', async (name) => {
    const { user, sheet } = await openWith();
    const save = vi.spyOn(profileRepository, 'save');
    expect(keep()).toHaveFocus();

    await user.click(sheet.getByRole('button', { name }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(chooseButton()).toHaveFocus();
    expect(save).not.toHaveBeenCalled();
    await expect(load()).resolves.toEqual(stored);
  });

  it('stays open when the write fails, and works on a second try (AC-17)', async () => {
    const storage = stubBrowserStorage();
    const { user } = await openWith();
    vi.spyOn(profileRepository, 'save').mockRejectedValueOnce(new Error('Quota'));

    await user.click(replace());

    expect(await screen.findByRole('alert')).toHaveTextContent(FAILED);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText(RESTORED)).toBeNull();
    expect(storage.persist).not.toHaveBeenCalled();
    await expect(load()).resolves.toEqual(stored);

    await user.click(replace());

    expect(await screen.findByText(RESTORED)).toBeInTheDocument();
    await expect(load()).resolves.toEqual(sampleProfile);
  });

  it('asks the browser to keep the data after a Restore (AC-18, AC-20)', async () => {
    const storage = stubBrowserStorage({ granted: true });
    const { user } = await openWith();
    expect(storage.persist).not.toHaveBeenCalled();

    await user.click(replace());

    expect(await screen.findByText(/^Your browser agreed to keep/)).toBeInTheDocument();
    expect(storage.persist).toHaveBeenCalledOnce();
  });

  it('does not wait for the browser to answer (AC-19)', async () => {
    const storage = stubBrowserStorage();
    storage.persist.mockReturnValue(new Promise<boolean>(() => undefined));
    const { user } = await openWith();

    await user.click(replace());

    expect(await screen.findByText(RESTORED)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(storage.persist).toHaveBeenCalledOnce();
  });

  it.each([
    ['an older Start month (EC-5)', { ...sampleProfile, startMonth: '2020-01' }],
    [
      'a Scenario over gross pay (EC-6)',
      FinancialProfileSchema.parse({
        ...sampleProfile,
        scenarios: [
          {
            id: sampleIds.scenario,
            name: 'Too much',
            changes: [
              {
                id: sampleIds.contributionChange,
                kind: 'contribution-amount',
                accountId: sampleIds.account401k,
                fromPeriod: 0,
                monthlyContribution: 900_000,
              },
            ],
          },
        ],
      }),
    ],
    [
      'an amount too large for the engine (EC-7)',
      {
        ...sampleProfile,
        expenses: sampleProfile.expenses.map((expense) => ({
          ...expense,
          monthlyAmount: cents(Number.MAX_SAFE_INTEGER),
        })),
      },
    ],
  ])('restores a Backup with %s', async (_, profile) => {
    const { user } = await openWith(profile);

    await user.click(replace());

    expect(await screen.findByText(RESTORED)).toBeInTheDocument();
    await expect(load()).resolves.toEqual(profile);
  });
});

describe('Restore a backup: what is stored (spec 009)', () => {
  const unreadable = { startMonth: 'December' };
  const downloadFirst = () =>
    screen.queryByRole('button', { name: 'Download current numbers first' });
  const button = (name: string) => screen.getByRole('button', { name });

  it('downloads the stored numbers, not the chosen Backup, and stays open (AC-14, AC-18)', async () => {
    const storage = stubBrowserStorage({ granted: true });
    const { user, sheet } = await openWith();

    await user.click(sheet.getByRole('button', { name: 'Download current numbers first' }));

    expect(downloadFile).toHaveBeenCalledOnce();
    const [text, name, type] = vi.mocked(downloadFile).mock.calls[0] ?? [];
    const exportedAt = new Date((JSON.parse(text ?? '') as { exportedAt: string }).exportedAt);
    expect(text).toBe(createBackup(stored, exportedAt));
    expect(exportedAt).not.toEqual(EXPORTED_AT);
    expect(type).toBe('application/json');
    expect(sheet.getByRole('status')).toHaveTextContent(
      `Created ${name ?? ''}. Check that it's in your downloads.`,
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(storage.persist).not.toHaveBeenCalled();
  });

  it('has no warning and no download without a profile (AC-15)', async () => {
    await db.profiles.clear();
    const { sheet } = await openWith();

    expect(screen.getByRole('dialog')).toHaveAccessibleName('Restore this backup?');
    expect(sheet.getByText(/^It contains 1 earner/)).toBeInTheDocument();
    expect(sheet.queryByText(/undo/)).toBeNull();
    expect(downloadFirst()).toBeNull();
    expect(button('Restore')).toBeEnabled();
    expect(button('Cancel')).toHaveFocus();
  });

  it('keeps its message when a first profile appears (AC-15, AC-12)', async () => {
    await db.profiles.clear();
    const { user } = await openWith();

    await user.click(button('Restore'));

    expect(await screen.findByRole('region', { name: 'Save a backup' })).toBeInTheDocument();
    expect(screen.getByText(RESTORED)).toBeInTheDocument();
    await expect(load()).resolves.toEqual(sampleProfile);
  });

  it('warns that unreadable numbers are deleted, without a download (AC-16)', async () => {
    await db.profiles.put(unreadable, PROFILE_KEY);
    const { sheet } = await openWith();

    expect(screen.getByRole('dialog')).toHaveAccessibleName(
      "Replace the numbers that can't be read?",
    );
    expect(
      sheet.getByText(
        "This deletes the numbers on this device that can't be read. They can't be downloaded first, and you can't undo it.",
      ),
    ).toBeInTheDocument();
    expect(downloadFirst()).toBeNull();
    expect(keep()).toHaveFocus();
  });

  it('keeps the unreadable row after "Keep my numbers" (AC-16)', async () => {
    await db.profiles.put(unreadable, PROFILE_KEY);
    const { user } = await openWith();

    await user.click(keep());

    await expect(db.profiles.get(PROFILE_KEY)).resolves.toEqual(unreadable);
  });

  it('makes unreadable data readable again (AC-16)', async () => {
    await db.profiles.put(unreadable, PROFILE_KEY);
    const { user } = await openWith();

    await user.click(replace());

    expect(await screen.findByRole('region', { name: 'Save a backup' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    await expect(load()).resolves.toEqual(sampleProfile);
  });

  it('changes when a first profile is saved in another tab (EC-4)', async () => {
    await db.profiles.clear();
    await openWith();

    await profileRepository.save(stored);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toHaveAccessibleName('Replace your numbers?');
    });
    expect(downloadFirst()).toBeInTheDocument();
    expect(screen.getByText(/You can't undo it\./)).toBeInTheDocument();
    expect(keep()).toHaveFocus();
  });

  it('fails, and deletes nothing, when the database cannot be opened (EC-12)', async () => {
    db.close();
    try {
      const { user } = await openWith();
      expect(screen.getByRole('dialog')).toHaveAccessibleName(
        "Replace the numbers that can't be read?",
      );

      await user.click(replace());

      expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent(
        FAILED,
      );
    } finally {
      await db.open();
    }
    await expect(load()).resolves.toEqual(stored);
  });
});
