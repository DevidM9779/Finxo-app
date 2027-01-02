import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';

import { BackupScreen } from '@/features/backup/BackupScreen';

export const chooseButton = () => screen.getByRole('button', { name: 'Choose a backup file' });
export const fileInput = () => screen.getByLabelText<HTMLInputElement>('Backup file');

/** Opens `/backup` and waits for "Restore a backup". */
export async function openBackupScreen() {
  render(
    <MemoryRouter initialEntries={['/backup']}>
      <BackupScreen />
    </MemoryRouter>,
  );
  await screen.findByRole('region', { name: 'Restore a backup' });
  return userEvent.setup();
}
