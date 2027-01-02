# 009. Tasks

Each task is one red → green → refactor cycle, touches about 3 files or fewer (tests not counted) and ends with `pnpm check` green.
Order: glossary → db → lib → UI → e2e. There are no schema, engine, migration or worker tasks, and no task touches a protected path.

`sampleProfile` and `profileArbitrary` come from spec 004.

- [x] **T1** [AC-23] Add Restore to the Glossary
  - Test first: none (docs only).
  - Implement: `docs/product.md` §3: add **Restore** after **Backup**, exactly as in spec.md.
  - Done when: the text matches spec.md, and `pnpm check` is green.
  - Done: docs/product.md

- [x] **T2** [AC-20, EC-13, EC-14] Read whether the browser keeps the data
  - Test first: `src/db/persistentStorage.test.ts`:
    - `persisted()` true → `kept`, false → `not-kept`. `persist()` is never called;
    - no `navigator.storage`, no `persist`, no `persisted`, or a `persisted()` that rejects → `unsupported`, and it never throws;
    - the existing tests of `requestPersistentStorage` pass unchanged.
  - Implement: `src/db/persistentStorage.ts`
  - Done when: tests pass.
  - Done: src/db/persistentStorage.ts, src/db/persistentStorage.test.ts

- [x] **T3** [AC-5, AC-10, EC-8] Download a file, and write a time in words
  - Test first: `src/lib/downloadFile.test.ts` and `src/lib/format.test.ts`:
    - one click on a link with the given name and an object URL whose Blob has the given text and type. The link is gone afterwards;
    - the URL is revoked after 60 seconds, not before (fake timers);
    - `2026-12-24T18:30:15.250Z` in UTC → "December 24, 2026 at 6:30 PM", and in `America/New_York` → "December 24, 2026 at 1:30 PM". A date in 1970 and one in 2099 are written as they are.
  - Implement: `src/lib/downloadFile.ts`, `src/lib/format.ts`
  - Done when: tests pass.
  - Done: src/lib/downloadFile.ts, src/lib/format.ts, and their tests

- [x] **T4** [AC-5, AC-9, AC-10, AC-11, EC-9, EC-11, EC-15] Write the texts of a Backup
  - Test first: `src/features/backup/backupText.test.ts`:
    - `backupFileName` for December 27, 2026 → `finxo-backup-2026-12-27.json`, also at 11:30 PM local time;
    - property: for any date from 2000 to 2099, the name holds the local year, month and day, with zeros;
    - `backupContents(sampleProfile)` → "1 earner, 1 other income, 3 expenses, 2 debts, 3 accounts, 2 assets, and 3 changes". One Earner and nothing else → "1 earner". An empty Scenario isn't mentioned;
    - property: for any `profileArbitrary`, the numbers in the text add up to the number of items and Changes. An item called `<b>Rent</b>` is counted, not named;
    - each of the four reasons gives its message, and lowered runs give "5,000" and "1,000".
  - Implement: `src/features/backup/backupText.ts`
  - Done when: tests pass, and the texts match the table in spec.md.
  - Done: src/features/backup/backupText.ts, src/features/backup/backupText.test.ts

- [x] **T5** [AC-1, AC-3, AC-4, AC-18, AC-20, EC-13, EC-14] Open `/backup`, with the storage status
  - Test first: `src/features/backup/BackupScreen.test.tsx`, `src/features/backup/StorageSection.test.tsx` and `src/app/App.test.tsx`:
    - with a profile: the heading and both links. Without one: no redirect, and "Start with rough numbers" goes to `/start`. With unreadable data: the alert, no links, and the row stays as it is;
    - each of the three states shows its text. Only "not kept" has the button;
    - the button: agreed → the "kept" text. Refused → the status, and the button stays. Opening the screen never calls `persist()`.
  - Implement: `src/features/backup/BackupScreen.tsx`, `src/features/backup/StorageSection.tsx`, `src/features/backup/useStorageStatus.ts` (and the route in `App.tsx`)
  - Done when: tests pass.
  - Done: src/features/backup/{BackupScreen,StorageSection,useStorageStatus}, src/app/App.tsx, and their tests

- [x] **T6** [AC-1, AC-3, AC-4, AC-5, AC-6, AC-18, AC-20, EC-10] Download a Backup
  - Test first: `src/features/backup/BackupScreen.test.tsx`, with `@/lib/downloadFile` mocked and a fixed date:
    - "Download backup" passes `createBackup(sampleProfile, now)`, the name and `application/json`. `readBackup` on that text gives `sampleProfile`;
    - the text about encryption is there before the tap, and the status after it. A second tap downloads again, with the same name;
    - the browser is asked once per tap, after the download, and the storage state follows its answer;
    - no section "Save a backup" without a profile or with unreadable data.
  - Implement: `src/features/backup/DownloadBackup.tsx`, `src/features/backup/BackupScreen.tsx`
  - Done when: tests pass.
  - Done: src/features/backup/{DownloadBackup,SaveSection,BackupScreen}, and BackupScreen.test.tsx

- [x] **T7** [AC-8, AC-9, EC-1, EC-2, EC-3] Choose a file and check it
  - Test first: `src/features/backup/RestoreSection.test.tsx`:
    - a valid Backup opens the confirmation, and the stored profile is unchanged;
    - a file for each of the four reasons shows its alert and no confirmation, and the stored profile is unchanged. A valid file afterwards clears the alert;
    - the same file twice is read twice. A cancelled picker leaves the alert there;
    - the button is disabled while a file is read.
  - Implement: `src/features/backup/RestoreSection.tsx`, `src/features/backup/RestoreSheet.tsx` (title, summary and Close only), `src/features/backup/BackupScreen.tsx`
  - Done when: tests pass, and nothing is written in any of them.
  - Done: src/features/backup/{RestoreSection,RestoreSheet,BackupScreen}, RestoreSection.test.tsx and fixtures

- [x] **T8** [AC-7, AC-10, AC-11, AC-12, AC-13, AC-17, AC-18, AC-19, EC-3, EC-5, EC-6, EC-7] Replace the numbers after a confirmation
  - Test first: `src/features/backup/RestoreSheet.test.tsx`:
    - the title, date, month, contents and warning for `sampleProfile`. The line about runs only for a Backup with 5,000;
    - "Replace my numbers" → `load()` deep-equals the Backup's profile, one row is stored, the sheet is closed, and the message names the date. A double tap writes once;
    - "Keep my numbers" and Close write nothing. "Keep my numbers" has the focus first, and "Choose a backup file" after closing;
    - a `save()` that rejects → the alert, the sheet stays, the stored profile is unchanged, the browser isn't asked, and a second try works;
    - the browser is asked after a success. With a `persist()` that never answers, the message still appears;
    - a Backup with an old Start month, one over gross pay in its Scenario, and one with an amount too large for the engine are all restored.
  - Implement: `src/features/backup/RestoreSheet.tsx`, `src/features/backup/RestoreSection.tsx`, `src/features/backup/BackupScreen.tsx`
  - Done when: tests pass.
  - Done: src/features/backup/{RestoreSheet,RestoreSection,BackupScreen}, RestoreSheet.test.tsx

- [x] **T9** [AC-14, AC-15, AC-16, AC-17, AC-18, EC-4, EC-12] Fit the confirmation to what is stored
  - Test first: `src/features/backup/RestoreSheet.test.tsx`:
    - "Download current numbers first" passes the stored profile and not the chosen one, keeps the sheet open, shows the status, and doesn't ask the browser;
    - nothing stored: "Restore this backup?", "Restore" and "Cancel", no warning, no download. After "Restore", the message is still there and "Save a backup" appears;
    - unreadable data: its title and warning, no download. "Replace my numbers" makes it readable, "Keep my numbers" leaves the row as it is;
    - a profile saved while the sheet is open changes the sheet to the variant with the warning;
    - with a database that can't be opened, a Restore shows the alert of AC-17.
  - Implement: `src/features/backup/RestoreSheet.tsx`, `src/features/backup/RestoreSection.tsx`
  - Done when: tests pass.
  - Done: src/features/backup/{RestoreSheet,RestoreSection,BackupScreen}, RestoreSheet.test.tsx; src/db/profileRepository.ts and its test (EC-12 guard, approved by the user)

- [x] **T10** [AC-2, AC-18, AC-19] Lead to `/backup`, and ask after the quick start
  - Test first: `src/features/items/NumbersScreen.test.tsx`, `src/features/onboarding/OnboardingScreen.test.tsx` and `src/app/App.test.tsx`:
    - "Your numbers" shows the line, and its link opens `/backup`;
    - the start form shows "Restore it" for a new user, and not with a stored profile;
    - at each route that can show the unreadable message, "Restore a backup" opens `/backup`. On `/backup` that link is missing;
    - a successful quick start asks the browser once and goes to the Sankey, also with a `persist()` that never answers. A refused or invalid save doesn't ask.
  - Implement: `src/features/items/NumbersScreen.tsx`, `src/features/onboarding/OnboardingScreen.tsx`, `src/ui/unreadable-profile.tsx`
  - Done when: tests pass, and the existing tests of these screens pass unchanged.
  - Done: src/ui/unreadable-profile.tsx, NumbersScreen.tsx, OnboardingScreen.tsx, BackupScreen.tsx, and their tests (App.test.tsx)

- [x] **T11** [AC-7, AC-12, AC-13, AC-16, AC-20, AC-21, AC-22] Test the journey end to end
  - Test first: `tests/e2e/backup.spec.ts`, on every project:
    - quick start, "Keep a backup", download. The file has the expected name and is a Backup. In a new browser context, "Restore it" on the start form, choose the file, "Restore", and see the same amounts in the Sankey, also after a reload;
    - change Housing and choose the file. Escape and a tap on the backdrop change nothing. Then "Replace my numbers": a second tab on the Sankey shows the old amount again without a reload;
    - a text file that isn't a Backup shows its message, and the numbers stay;
    - with `persist` and `persisted` replaced before the app loads: refused, then agreed;
    - unreadable data in IndexedDB: from the message to `/backup`, restore, and the Sankey works;
    - `/backup` and the confirmation at 375px and 320px: no sideways scrolling, touch areas of at least 44px, and confirming a Restore from the keyboard;
    - no request goes to another origin.
  - Implement: only what the tests still show to be missing.
  - Done when: `pnpm check`, `pnpm build` and `pnpm test:e2e` are green, and `git diff` shows no change to `package.json`, the lockfile, config files or `src/db/migrations/`.
  - Done: tests/e2e/backup.spec.ts
