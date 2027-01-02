import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createBackup, MAX_BACKUP_BYTES } from '@/db/backup';
import { db } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { backupFile, EXPORTED_AT, fileWith } from '@/features/backup/__fixtures__/backupFiles';
import {
  chooseButton,
  fileInput,
  openBackupScreen,
} from '@/features/backup/__fixtures__/restoreScreen';
import { sampleProfile } from '@/schemas/__fixtures__/profile';

/** What is stored, so that a write of the Backup's profile would show. */
const stored = { ...sampleProfile, startMonth: '2026-11' };

beforeEach(async () => {
  await db.profiles.clear();
  await profileRepository.save(stored);
});

const dialog = () => screen.queryByRole('dialog');
const unchanged = () => expect(profileRepository.load()).resolves.toEqual(stored);

const newerVersion = JSON.stringify({ app: 'finxo', schemaVersion: 99 });
const damaged = createBackup({ ...sampleProfile, earners: [] }, EXPORTED_AT);

const badFiles = [
  [
    'too large',
    fileWith('x'.repeat(MAX_BACKUP_BYTES + 1)),
    'This file is too large to be a Finxo backup. Nothing was changed.',
  ],
  ['not a Backup', fileWith('Rent: 1500'), "This isn't a Finxo backup file. Nothing was changed."],
  [
    'from a newer version',
    fileWith(newerVersion),
    'This backup comes from a newer version of Finxo. Reload the app and try again. Nothing was changed.',
  ],
  [
    'damaged',
    fileWith(damaged),
    "This backup is damaged or was edited, so it can't be restored. Nothing was changed.",
  ],
] as const;

describe('Restore a backup: choosing a file (spec 009)', () => {
  it('opens the file picker, for JSON files (AC-8)', async () => {
    const user = await openBackupScreen();
    const click = vi.spyOn(fileInput(), 'click');

    await user.click(chooseButton());

    expect(click).toHaveBeenCalledOnce();
    expect(fileInput()).toHaveAttribute('accept', '.json,application/json');
  });

  it('opens the confirmation for a valid Backup, and writes nothing (AC-8)', async () => {
    const user = await openBackupScreen();

    await user.upload(fileInput(), backupFile(sampleProfile));

    expect(await screen.findByRole('dialog')).toHaveAccessibleName('Replace your numbers?');
    expect(screen.queryByRole('alert')).toBeNull();
    await unchanged();
  });

  it.each(badFiles)('explains a file that is %s, and changes nothing (AC-9)', async (...row) => {
    const [, file, message] = row;
    const user = await openBackupScreen();

    await user.upload(fileInput(), file);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(dialog()).toBeNull();
    await unchanged();
  });

  it('clears the alert when another file is chosen (AC-9)', async () => {
    const user = await openBackupScreen();
    await user.upload(fileInput(), fileWith('no'));
    await screen.findByRole('alert');

    await user.upload(fileInput(), backupFile(sampleProfile));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reads the same file again (EC-1)', async () => {
    const user = await openBackupScreen();
    const file = backupFile(sampleProfile);
    const read = vi.spyOn(file, 'text');

    await user.upload(fileInput(), file);
    await user.click(await screen.findByRole('button', { name: 'Close' }));
    await user.upload(fileInput(), file);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(read).toHaveBeenCalledTimes(2);
    await unchanged();
  });

  it('changes nothing when the picker is cancelled (EC-2)', async () => {
    const user = await openBackupScreen();
    await user.upload(fileInput(), fileWith('no'));
    await screen.findByRole('alert');

    fireEvent.change(fileInput(), { target: { files: [] } });

    expect(screen.getByRole('alert')).toHaveTextContent("This isn't a Finxo backup file.");
    expect(dialog()).toBeNull();
  });

  it('disables the button while a file is read (EC-3)', async () => {
    const user = await openBackupScreen();
    const file = backupFile(sampleProfile);
    let finish: (text: string) => void = () => undefined;
    vi.spyOn(file, 'text').mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );

    await user.upload(fileInput(), file);

    expect(chooseButton()).toBeDisabled();
    finish(createBackup(sampleProfile, EXPORTED_AT));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(chooseButton()).toBeEnabled();
  });
});
