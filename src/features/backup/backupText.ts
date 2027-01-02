import type { BackupAdjustment, BackupReadResult } from '@/db/backup';
import type { FinancialProfile } from '@/schemas/profile';

/** The texts about a Backup that depend on it (spec 009). */

type ReadReason = Extract<BackupReadResult, { ok: false }>['reason'];

const READ_PROBLEMS: Record<ReadReason, string> = {
  'too-large': 'This file is too large to be a Finxo backup. Nothing was changed.',
  'not-a-backup': "This isn't a Finxo backup file. Nothing was changed.",
  'newer-version':
    'This backup comes from a newer version of Finxo. Reload the app and try again. Nothing was changed.',
  'invalid-profile':
    "This backup is damaged or was edited, so it can't be restored. Nothing was changed.",
};

const twoDigits = (value: number) => String(value).padStart(2, '0');

/** The name holds the date in the user's time zone. */
export function backupFileName(date: Date): string {
  const month = twoDigits(date.getMonth() + 1);
  return `finxo-backup-${String(date.getFullYear())}-${month}-${twoDigits(date.getDate())}.json`;
}

const list = new Intl.ListFormat('en-US', { type: 'conjunction' });
const count = new Intl.NumberFormat('en-US');

/** How many items and Changes the profile holds, e.g. "1 earner and 2 expenses". No names. */
export function backupContents(profile: FinancialProfile): string {
  const kinds: [number, string, string][] = [
    [profile.earners.length, 'earner', 'earners'],
    [profile.otherIncomes.length, 'other income', 'other incomes'],
    [profile.expenses.length, 'expense', 'expenses'],
    [profile.debts.length, 'debt', 'debts'],
    [profile.accounts.length, 'account', 'accounts'],
    [profile.assets.length, 'asset', 'assets'],
    [profile.scenarios[0]?.changes.length ?? 0, 'change', 'changes'],
  ];
  return list.format(
    kinds
      .filter(([length]) => length > 0)
      .map(([length, one, many]) => `${count.format(length)} ${length === 1 ? one : many}`),
  );
}

export function readProblem(reason: ReadReason): string {
  return READ_PROBLEMS[reason];
}

export function runsLowered({ from, to }: BackupAdjustment): string {
  return `This backup used ${count.format(from)} simulation runs. Finxo lowers it to ${count.format(to)} to keep the app fast.`;
}
