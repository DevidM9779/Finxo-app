# 009. Backup and Restore

- Status: Approved.
- Date: 2026-12-27
- Product area: Data and platform · MVP
- OnboardingPath: both

## What

Users save all their numbers as a file, and bring them back on the same or another device.

- **"Backup and restore"**, a new screen at `/backup`. It downloads a Backup, restores one, and says whether the browser keeps Finxo's data.
- **A question before anything is replaced.** It shows what is in the Backup, and offers to download the current numbers first.
- **Persistent storage.** After key saves, Finxo asks the browser not to clear its data when the device runs low on space.
- **A fixed reminder** in "Your numbers" that the data is only on this device.

Spec 004 already built and tested the parts underneath: `createBackup`, `readBackup` and `requestPersistentStorage`. Nothing in the app calls them yet. This spec adds the screen and the wiring.

## Why

- Journey 7, _Keep it safe_, is a journey of product.md §4 that has no screen yet.
- Principle 3, _Private by default_: there is no server copy. ADR 0002 calls export and import "the only safety net", and says that the UI should encourage backups.
- Since specs 006–008, a profile can hold a lot of typing. Browsers can clear it: when space runs low, and in Safari after about 7 days of use without a visit.
- Persistent storage helps but isn't enough. Chrome and Safari decide on their own and often refuse a new site, so the Backup file matters most.

## Glossary

- Uses: Backup, FinancialProfile, Start month, Earner, OtherIncome, Expense, Debt, Account, Asset, Scenario, Change, Assumptions.
- New terms (added to product.md by Task 1):
  - **Restore**: replacing the FinancialProfile on this device with the one in a Backup, after the user confirms it. The replaced one is not kept.

## Scope

### In scope

- Route `/backup`, linked from "Your numbers", from the start form of a new user, and from the message that the stored data can't be read.
- Downloading a Backup, choosing and checking a file, the confirmation, and the Restore.
- The storage status, a button that asks the browser, and asking after a quick start, a download and a Restore.
- The Glossary.

### Out of scope

- Encrypting Backups, merging one into the current numbers, and an undo after a Restore (spec 004).
- The date of the last Backup and dated reminders. They need a stored setting, so a migration and an ADR.
- Automatic Backups, the share sheet of phones, and saving to a cloud drive.
- CSV or PDF export, and a button that deletes all data.
- Downloading or repairing stored data that can't be read.
- Changes to the Backup format, the FinancialProfile schema or Dexie. New dependencies and config changes.

## Acceptance criteria

`sampleProfile` is the test profile of spec 004. Copy in quotes is exact; the longer texts are in "Copy and education constraints".

**The screen**

- **AC-1**: `/backup` has the heading "Backup and restore" and, with a stored profile, the sections "Save a backup", "Restore a backup" and "Storage on this device", and the links "Your numbers" and "See your month".
- **AC-2**: "Your numbers" shows "Your numbers are only on this device." with the link "Keep a backup" to `/backup`. The start form shows "Have a backup?" with the link "Restore it", but only when no profile is stored. Wherever the app says that the stored numbers can't be read, except on `/backup` itself, the link "Restore a backup" follows.
- **AC-3**: Without a stored profile, `/backup` doesn't redirect. It shows the sections "Restore a backup" and "Storage on this device", and the link "Start with rough numbers" to `/start` instead of the two links of AC-1.
- **AC-4**: When the stored data can't be read, `/backup` says so and shows the same sections as AC-3, with neither download nor links to other screens. The stored data stays as it is until a Restore.

**Download**

- **AC-5**: "Download backup" saves a file whose text is `createBackup(profile, now)`, of type `application/json`. On December 27, 2026 in the user's time zone, its name is `finxo-backup-2026-12-27.json`. The file is made on the device.
- **AC-6**: Before the button, the screen says that the file isn't encrypted. After the tap, a status names the file and asks the user to check their downloads. It doesn't claim that the file was saved, because browsers don't report that.
- **AC-7**: Restoring a downloaded file on a device without data gives a deep-equal profile, including Assumptions, the Start month and the Scenario.

**Choosing a file**

- **AC-8**: "Choose a backup file" opens the file picker of the device. A valid Backup opens the confirmation. Nothing is written until the user confirms.
- **AC-9**: A file that can't be restored opens no confirmation and changes nothing. An alert under the button gives the message for its reason: `too-large`, `not-a-backup`, `newer-version` or `invalid-profile`. Choosing another file clears it.

**Confirming**

- **AC-10**: With a stored profile, the confirmation is titled "Replace your numbers?". It shows when the Backup was exported (in the user's time zone), the month of its balances, and what it contains. For `sampleProfile`: "1 earner, 1 other income, 3 expenses, 2 debts, 3 accounts, 2 assets, and 3 changes". It says that everything is replaced and that this can't be undone. Kinds with no items aren't listed.
- **AC-11**: If reading the Backup lowered its simulation runs, the confirmation says so, with both numbers.
- **AC-12**: "Replace my numbers" stores the Backup's profile in one write, closes the confirmation, and shows "Restored your backup from {date}." on `/backup`. Every screen then shows the restored numbers without a reload, also in other tabs.
- **AC-13**: "Keep my numbers", Close, Escape and a tap on the backdrop close the confirmation and change nothing. "Keep my numbers" has the focus when the confirmation opens. After closing, the focus is on "Choose a backup file".
- **AC-14**: "Download current numbers first" saves the stored profile as in AC-5, not the chosen Backup. The confirmation stays open and shows the status of AC-6.
- **AC-15**: Without a stored profile, the confirmation is titled "Restore this backup?", with the buttons "Restore" and "Cancel". It has no warning and no download.
- **AC-16**: When the stored data can't be read, the confirmation is titled "Replace the numbers that can't be read?". It says that they are deleted and can't be downloaded first. Its buttons are those of AC-10 without the download. After a Restore, every screen works again.
- **AC-17**: If the write fails, the confirmation stays open and an alert says that nothing was changed. The stored data is what it was. The button works again.

**Persistent storage**

- **AC-18**: `requestPersistentStorage()` is called after a successful quick start, after "Download backup", after a successful Restore, and by the button of AC-20. It is never called on page load, after a failed save, or by the download inside the confirmation.
- **AC-19**: The request never holds anything up. While the browser is still asking the user, the quick start has already gone to the Sankey, and a Restore already shows its message. A refusal or a failed request never shows an error.
- **AC-20**: "Storage on this device" shows one of three states: kept, not kept, or not supported. Only "not kept" has the button "Ask browser to keep my data". If the browser agrees, the state changes at once. If it refuses, a status says so. The state also follows the requests that a download or a Restore makes.

**Everywhere**

- **AC-21**: No request leaves the origin during any step, and none carries user data. The Dexie version, `package.json`, the lockfile and the config files don't change.
- **AC-22**: At 375px and 320px, `/backup` and the confirmation don't scroll sideways, and every control is at least 44px tall. Everything works from the keyboard. Every status and alert is announced.
- **AC-23**: product.md's Glossary contains **Restore** exactly as above.

## Edge cases

- **EC-1**: The same file is chosen twice in a row, for example after "Keep my numbers" → it is read again.
- **EC-2**: The file picker is cancelled → nothing changes, and a message that was there stays.
- **EC-3**: A double tap on "Replace my numbers" → one write. Buttons that write or read are disabled while they work.
- **EC-4**: While the confirmation is open, the stored data changes in another tab, for example because a first profile is saved there → the confirmation changes to the variant that fits (AC-10, AC-15, AC-16).
- **EC-5**: A Backup with an older Start month → restored as it is. "Your balances are from …" appears as usual (spec 006).
- **EC-6**: A Backup whose Scenario breaks the gross pay rule → restored. "Try changes" explains it (spec 008, AC-10).
- **EC-7**: A Backup with an amount too large for the engine → restored. The Sankey says "That amount is too large to estimate." (spec 005).
- **EC-8**: An export date in the future or long ago → shown as it is. It is information, not a check.
- **EC-9**: A name such as `<b>Rent</b>` in a Backup → plain text on every screen, as for typed names. The confirmation shows counts, not names.
- **EC-10**: Two downloads on the same day → the same name. The browser adds its own number.
- **EC-11**: A download at 11:30 PM in New York → that day's date in the name, although UTC is a day ahead.
- **EC-12**: IndexedDB can't be opened, or a newer version of the app has upgraded it → treated as unreadable. A Restore fails as in AC-17, and nothing is deleted.
- **EC-13**: A browser without `navigator.storage`, or without `persist` → "not supported", without a button. Asking after a save does nothing.
- **EC-14**: Storage is already persistent → the browser isn't asked again.
- **EC-15**: The profile has an empty Scenario → the confirmation doesn't mention changes.

## Copy and education constraints

No text says "will" or "guaranteed", and none promises that data is safe. The Backup isn't a Projection, so nothing here needs an estimate label or a Band.

| Where                    | Text                                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Save a backup            | A file with everything you entered. Keep it somewhere safe: you can restore it on this or another device.                                   |
| Not encrypted            | The file isn't encrypted. Anyone who opens it can read your finances.                                                                       |
| After a download         | Created finxo-backup-2026-12-27.json. Check that it's in your downloads.                                                                    |
| Restore a backup         | Choose a backup file to bring your numbers back. You see what's in it before anything changes.                                              |
| `too-large`              | This file is too large to be a Finxo backup. Nothing was changed.                                                                           |
| `not-a-backup`           | This isn't a Finxo backup file. Nothing was changed.                                                                                        |
| `newer-version`          | This backup comes from a newer version of Finxo. Reload the app and try again. Nothing was changed.                                         |
| `invalid-profile`        | This backup is damaged or was edited, so it can't be restored. Nothing was changed.                                                         |
| Confirmation, summary    | Backup from December 24, 2026 at 6:30 PM, with balances from December 2026. · It contains 1 earner, 1 other income, 3 expenses, …           |
| Confirmation, runs       | This backup used 5,000 simulation runs. Finxo lowers it to 1,000 to keep the app fast.                                                      |
| Confirmation, stored     | This replaces everything in Finxo on this device, including your scenario. You can't undo it.                                               |
| Confirmation, unreadable | This deletes the numbers on this device that can't be read. They can't be downloaded first, and you can't undo it.                          |
| Restore failed           | Could not restore this backup. Nothing was changed. Please try again.                                                                       |
| After a Restore          | Restored your backup from December 24, 2026 at 6:30 PM.                                                                                     |
| Storage, kept            | Your browser agreed to keep Finxo's data when the device runs low on space. Clearing your browsing data still deletes it, so keep a backup. |
| Storage, not kept        | Your browser may clear Finxo's data when the device runs low on space, or when you haven't visited for a while. Keep a backup.              |
| Storage, not supported   | This browser can't say whether it keeps Finxo's data. Keep a backup.                                                                        |
| Storage, refused         | Your browser didn't agree this time. That is common for sites you've just started using. A backup file is the safer copy.                   |

Candidate GlossaryTerms: none.

## Decisions log

- Q: Where do Backup and Restore live? → A: On their own screen, `/backup`, linked from "Your numbers", the start form and the unreadable message. (user)
- Q: When is the browser asked to keep the data? → A: After the quick start, a download and a Restore, plus a button and a status on `/backup`. (user)
- Q: How are backups encouraged? → A: A fixed line in "Your numbers". No date is stored, so there is no migration and no ADR. (user)
- Q: What does the confirmation offer? → A: The Backup's date and contents, and a download of the current numbers first. Unreadable data can be replaced after a warning. (user)
- Confirmed by the user in the scope summary: the file name with the local date, the variant for a new device, staying on `/backup` after a Restore, the lowered runs before the confirmation, no download of unreadable data, the term Restore, and the out-of-scope list.
- From spec 004: no undo, and runs lowered to 1,000 (user). No encryption, and a limit of 1 MB (proposed by Claude, confirmed by the user).
- Chosen by Claude, because the user delegated implementation details, and open to change at review:
  - the download inside the confirmation doesn't ask the browser, because the Restore asks a moment later (AC-18);
  - the start form offers a Restore only to new users (AC-2);
  - the confirmation shows counts instead of names (EC-9);
  - all copy and all messages.
