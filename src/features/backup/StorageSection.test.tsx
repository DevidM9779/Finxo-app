import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '@/db/database';
import {
  removeBrowserStorage,
  stubBrowserStorage,
} from '@/features/backup/__fixtures__/browserStorage';
import { BackupScreen } from '@/features/backup/BackupScreen';

const KEPT =
  "Your browser agreed to keep Finxo's data when the device runs low on space. Clearing your browsing data still deletes it, so keep a backup.";
const NOT_KEPT =
  "Your browser may clear Finxo's data when the device runs low on space, or when you haven't visited for a while. Keep a backup.";
const UNSUPPORTED = "This browser can't say whether it keeps Finxo's data. Keep a backup.";
const REFUSED =
  "Your browser didn't agree this time. That is common for sites you've just started using. A backup file is the safer copy.";

const storageStatus = () =>
  within(screen.getByRole('region', { name: 'Storage on this device' })).getByRole('status');
const askButton = () => screen.queryByRole('button', { name: 'Ask browser to keep my data' });

beforeEach(async () => {
  await db.profiles.clear();
});

afterEach(removeBrowserStorage);

async function open() {
  render(
    <MemoryRouter>
      <BackupScreen />
    </MemoryRouter>,
  );
  await screen.findByRole('region', { name: 'Storage on this device' });
  return userEvent.setup();
}

describe('Storage on this device (spec 009: AC-18, AC-20)', () => {
  it('says that the data is kept, without a button or a request (EC-14)', async () => {
    const storage = stubBrowserStorage({ persisted: true });
    await open();

    expect(await screen.findByText(KEPT)).toBeInTheDocument();
    expect(askButton()).toBeNull();
    expect(storage.persist).not.toHaveBeenCalled();
  });

  it('says that the data is not kept, and asks only after a tap', async () => {
    const storage = stubBrowserStorage();
    await open();

    expect(await screen.findByText(NOT_KEPT)).toBeInTheDocument();
    expect(askButton()).toBeInTheDocument();
    expect(storage.persist).not.toHaveBeenCalled();
  });

  it('says that the browser cannot tell, without a button (EC-13)', async () => {
    await open();

    expect(await screen.findByText(UNSUPPORTED)).toBeInTheDocument();
    expect(askButton()).toBeNull();
  });

  it('changes the state at once when the browser agrees', async () => {
    const storage = stubBrowserStorage({ granted: true });
    const user = await open();

    await user.click(await screen.findByRole('button', { name: 'Ask browser to keep my data' }));

    expect(await screen.findByText(KEPT)).toBeInTheDocument();
    expect(storageStatus()).toHaveTextContent(KEPT);
    expect(askButton()).toBeNull();
    expect(storage.persist).toHaveBeenCalledOnce();
  });

  it('says so in a status when the browser refuses, and keeps the button', async () => {
    stubBrowserStorage();
    const user = await open();
    await screen.findByText(NOT_KEPT);
    expect(screen.queryByText(REFUSED)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Ask browser to keep my data' }));

    expect(await screen.findByText(REFUSED)).toBeInTheDocument();
    expect(storageStatus()).toHaveTextContent(REFUSED);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(askButton()).toBeEnabled();
  });
});
