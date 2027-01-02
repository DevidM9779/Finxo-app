# 009. Plan

## Approach

The data layer exists and is tested (spec 004). This spec adds one feature folder, `src/features/backup/`, small helpers and the links.

1. Glossary.
2. Pieces without UI: the storage status, the download helper, and the texts.
3. The screen: storage, then download, then choosing a file, then the confirmation.
4. Links from other screens, and the request after the quick start.
5. End to end.

It follows the patterns of specs 006–008: `useStoredProfile` for reading, `Sheet` for the confirmation, a `role="status"` that is always rendered, and `role="alert"` for refusals.

## Schemas (src/schemas)

Unchanged. `BackupSchema` and `FinancialProfileSchema` already check the file. No domain type is added: the storage status is UI state, not stored data.

## Engine (src/engine)

Unchanged. There is no math, so there are no golden cases and no `roundCents()`.

## Persistence (src/db)

No Dexie change and no migration. `backup.ts` stays as it is.

**`profileRepository.ts`** (added during the build, approved by the user): Dexie also opens a database that a newer version of the app has upgraded, so `save()` would overwrite its data, against EC-12. `save()` now throws `NewerDatabaseError` in that case. Every write goes through it. `load()` runs the same check (added after review) and throws `StoredProfileInvalidError`, because a newer row can still pass this version's schema, which would drop the added fields.

- A Restore calls `profileRepository.save(profile)`: one validated `put` that replaces the row. It doesn't read the old row first, so it also works when that row can't be read.
- It doesn't go through `saveEdit()`. That edits an existing profile, and refuses amounts that the Sankey can't show (EC-7).

**`persistentStorage.ts`** gets one function next to `requestPersistentStorage()`:

```ts
/** Whether the browser keeps this site's data. `unsupported`: it can't be asked. */
export type StorageStatus = 'kept' | 'not-kept' | 'unsupported';

/** Only reads, so it never shows a prompt. Never throws. */
export async function getStorageStatus(storage?: BrowserStorage): Promise<StorageStatus>;
```

It gives `unsupported` when `persisted` or `persist` is missing, or when `persisted()` fails.

## Workers

Not needed. A Backup is at most 1 MB.

## UI (src/features, src/ui, src/lib)

**Helpers**

```ts
// src/lib/downloadFile.ts
/** Offers `text` as a file. The browser doesn't report whether the user kept it. */
export function downloadFile(text: string, name: string, type: string): void;

// src/lib/format.ts
/** An ISO time in words, by default in the user's time zone: "December 24, 2026 at 6:30 PM". */
export function formatDateTime(iso: string, timeZone?: string): string;
```

- `downloadFile` makes a `Blob`, an object URL and an `<a download>`, clicks it, and removes it. A timer revokes the URL after 60 seconds, because a browser can still be reading it right after the click.
- It runs directly in the tap, without an `await` before it, because browsers can block a download that doesn't come from a tap. So the caller passes the profile it already has from `useStoredProfile`.
- `formatDateTime` uses `Intl` with `dateStyle: 'long'` and `timeStyle: 'short'`. Some browsers put a narrow no-break space before "PM", so tests normalize spaces before comparing.

**`src/features/backup/`**

| File                  | Content                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------ |
| `BackupScreen.tsx`    | The heading, the links and the sections for each status of `useStoredProfile`                                |
| `StorageSection.tsx`  | The three states, the button and the refusal                                                                 |
| `useStorageStatus.ts` | `{ status, ask }`: reads the status once, and again after `ask()`, which calls `requestPersistentStorage()`  |
| `DownloadBackup.tsx`  | A button and its status message. Used on the screen and in the confirmation                                  |
| `RestoreSection.tsx`  | The button, the hidden file input, the alert and the message after a Restore                                 |
| `RestoreSheet.tsx`    | The confirmation, in three variants, and the write                                                           |
| `backupText.ts`       | Pure: `backupFileName(date)`, `backupContents(profile)`, `readProblem(reason)` and `runsLowered(adjustment)` |

- **One tree for every status.** `BackupScreen` shows or hides sections instead of returning a different component per status. Otherwise a first Restore (`missing` → `ready`) would unmount `RestoreSection`, and its message would be lost.
- **State** (ADR 0008): the read Backup, the messages and the refusal are `useState`. They belong to one screen and end with it, so there is no Zustand store. The stored profile only comes from Dexie. The confirmation gets the `StoredProfile` as a prop, so it follows other tabs (EC-4).
- **File input**: `<input type="file" accept=".json,application/json" hidden>` with an `aria-label`, opened by a real `Button`. Its value is cleared after each choice (EC-1). `accept` only filters the picker: `readBackup` decides.
- **Focus**: Safari doesn't focus a tapped button, so the sheet can't give the focus back by itself. Closing it uses `flushSync` and then focuses the button, like `keep` in `ItemFormFrame.tsx`.
- **Asking the browser** is always `void ask()` or `void requestPersistentStorage()`, never awaited by a save. `requestPersistentStorage()` never throws.
- **File content** reaches the screen only as counts, dates and numbers, through React's escaping. Never `dangerouslySetInnerHTML`.

**`/backup` at 375px**

```
Finxo
Backup and restore
Your numbers   See your month

Save a backup
A file with everything you entered. …
The file isn't encrypted. …
[        Download backup        ]
Created finxo-backup-2026-12-27.json. …

Restore a backup
Choose a backup file to bring your numbers back. …
[     Choose a backup file      ]   (secondary)

Storage on this device
Your browser may clear Finxo's data …
[  Ask browser to keep my data  ]   (secondary)
```

**The confirmation**

```
Replace your numbers?                X
Backup from December 24, 2026 at 6:30 PM,
with balances from December 2026.
It contains 1 earner, 1 other income, …
This replaces everything in Finxo on this
device, including your scenario. You can't
undo it.
[ Download current numbers first ]   (secondary)
[       Replace my numbers       ]
[        Keep my numbers         ]   (secondary, has the focus)
```

**Other screens**

- `NumbersScreen.tsx`: the line and link of AC-2 under "Balances from …". The navigation keeps its three links.
- `OnboardingScreen.tsx`: fields the user hasn't changed follow the stored numbers, so a form left open in another tab can't save old amounts over restored ones (AC-12, added after review); "Have a backup? Restore it" under the form when the status is `missing`, and `void requestPersistentStorage()` after a successful save, before `navigate('/')`.
- `unreadable-profile.tsx`: the link "Restore a backup" after the sentence. An optional prop leaves it out on `/backup`.
- `App.tsx`: the route, with `max-w-md` like "Your numbers".

## Files to touch

| Path                                           | New/Modify | Why                              | Protected? |
| ---------------------------------------------- | ---------- | -------------------------------- | ---------- |
| `docs/product.md`                              | Modify     | Glossary                         | No         |
| `src/db/persistentStorage.ts`                  | Modify     | The storage status               | No         |
| `src/db/profileRepository.ts`                  | Modify     | Don't write over newer data      | No         |
| `src/lib/downloadFile.ts`                      | New        | Save a file from the browser     | No         |
| `src/lib/format.ts`                            | Modify     | Export date in words             | No         |
| `src/features/backup/*`                        | New        | The screen                       | No         |
| `src/app/App.tsx`                              | Modify     | The route                        | No         |
| `src/features/items/NumbersScreen.tsx`         | Modify     | The reminder                     | No         |
| `src/features/onboarding/OnboardingScreen.tsx` | Modify     | The link, and asking the browser | No         |
| `src/ui/unreadable-profile.tsx`                | Modify     | The link                         | No         |
| `tests/e2e/backup.spec.ts`                     | New        | The journey                      | No         |

## Tests

- **Property tests (fast-check)**: `backupFileName` holds the local calendar date for any date from 2000 to 2099. The numbers in `backupContents` add up to the number of items and Changes for any `profileArbitrary`. The round trip of `createBackup` and `readBackup` is already covered by spec 004.
- **Golden cases**: none, because there is no math.
- **Component tests** (jsdom with `fake-indexeddb`): jsdom has no `URL.createObjectURL`, so component tests mock `@/lib/downloadFile`, and its own test stubs the two URL functions. `navigator.storage` is stubbed as in `persistentStorage.test.ts`.
- **E2e** (every project, including WebKit): a real download, a real file input, and a second browser context as the other device. The browser's answer to `persist()` can differ per project, so the test of the storage states replaces `StorageManager.prototype.persist` and `persisted` before the app loads.

## ADR impact

None.

- The newer-database check in `profileRepository` needs no new ADR: it enforces EC-12 and ADR 0020's one version number, without changing a schema, a data flow or stored data.

- ADR 0002 already decides on manual JSON files on the device, on persistent storage, and that the UI encourages backups.
- ADR 0020 already decides that reading only validates, that a Restore is a separate save, and the limits.
- When to ask the browser is a UI choice, recorded in the Decisions log. A stored date of the last Backup would need an ADR, and is out of scope.

## Approvals needed

None. No protected path, dependency, migration or config file is touched.

## Risks and open follow-ups

- **Uncommitted work:** spec 008 isn't committed yet, and this spec changes files that it also changed (`App.tsx`, `NumbersScreen.tsx`, `format.ts`, `product.md`). Commit 008 before `/build`, so that the two diffs stay apart.
- **Real devices:** Playwright's WebKit isn't an iPhone. Check once by hand on iOS Safari and Android Chrome that the download arrives and that the picker offers the `.json` file. If a picker greys out valid files, remove `accept`.
- **Safari and `persist()`:** no source found confirms that it protects against Safari's 7-day limit, so the copy doesn't claim it.
- **Firefox** isn't a Playwright project. Its prompt appears right after the quick start. Check once by hand that the Sankey is already there behind it.
- **Follow-ups:** a dated reminder (stored setting, migration, ADR), the share sheet on phones, encrypted Backups, and "Delete all my data".

Sources for browser behavior: [MDN, Storage quotas and eviction criteria](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria), [web.dev, Persistent storage](https://web.dev/articles/persistent-storage), [WebKit, Updates to Storage Policy](https://webkit.org/?p=14403), [WebKit bug 209501](https://bugs.webkit.org/show_bug.cgi?id=209501).
