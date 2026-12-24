# 004. Unified FinancialProfile, on-device storage and JSON Backup

- Status: Approved
- Date: 2026-12-24
- Product area: Data and platform · MVP (also the stored data behind Today's Sankey, Debts, Accounts and investments, Assets, and Projections and scenarios)
- OnboardingPath: both

## What

One **FinancialProfile** document that holds everything the user enters: Earners and other income, Expenses, Debts, Accounts, Assets, Assumptions and a Scenario. It is validated by one Zod schema, stored on the device in IndexedDB, and can be written to and read from a JSON **Backup** file.

- **One number, entered once.** Gross pay has a single name, `grossMonthlyIncome`, in the profile and in every engine input. A 401(k) or payroll HSA contribution is stored only on its Account, and the PreTaxDeductions are derived from it.
- **Fits the engines.** Small pure functions turn a FinancialProfile into the inputs of the tax, growth and debt engines (specs 001–003).
- **Versioned.** A Dexie migration converts the two-field profile saved by today's onboarding screen. Backups carry the same version number.
- **Safe to import.** A Backup is untrusted input: its size, lists and simulation runs are capped, and nothing is saved until it has been fully validated.

This spec covers the data layer. It adds no screens.

## Why

- Principle 7, _One picture, many lenses_: the Sankey, the Projections and the Insights must all read the same FinancialProfile. Today the profile has two fields, and the three engines each define their own inputs.
- Principle 3, _Private by default_: data stays on the device, so a Backup file is the only safety net (ADR 0002, journey 7).
- Two copies of one number drift apart. Today pay is called `grossMonthlyIncome` in the tax engine and `grossMonthlyPay` in the growth engine, and a 401(k) contribution exists as both a PreTaxDeduction and an Account contribution.
- A hand-edited or hostile file must not freeze the app. A file at the engine's limits (20 Accounts, 50 years, 10,000 runs) would take an estimated 25–30 seconds to simulate on a development Mac, and longer on a phone. That estimate scales up golden case G9 of spec 003, which took 0.24 s.

## Glossary

- Uses: Cents, Basis points (bps), Period, Horizon, FinancialProfile, Node, Flow, Debt, Account, AccountType, EmployerMatch, Asset, Equity, Assumptions, FilingStatus, Earner, PreTaxDeduction, TaxOverride, Baseline, Change, ExtraPayment, Scenario, ContributionGrowth.
- New terms (added to product.md by Task 1):
  - **Start month**: the calendar month (YYYY-MM) that the FinancialProfile's balances are from. Period 0 is this month, so a saved Change always points to the same date.
  - **OtherIncome**: monthly income that isn't an Earner's pay, such as side income or child support, entered after tax. It flows straight into Take-home pay.
  - **Expense**: money spent every month, with a name, a monthly amount and an ExpenseCategory. Benefit premiums taken from gross pay belong to the Earner instead.
  - **ExpenseCategory**: the kind of an Expense: `housing`, `utilities`, `groceries`, `dining`, `transportation`, `healthcare`, `insurance`, `childcare`, `subscriptions` or `other`.
  - **Backup**: a JSON file with a copy of the FinancialProfile, its version and its export date. It is created and read entirely on the device.
- Changed terms (Task 1):
  - **FinancialProfile**: the user's current financial situation: Start month, birth year, Earners, OtherIncomes, Expenses, Debts, Accounts, Assets and Assumptions, stored together with the user's Scenarios. It is the single input to everything else. Nodes and Flows are derived from it, not stored.
  - **Change**: one user edit applied from a given Period. In v1 there are three kinds: `extra-payment` (an ExtraPayment on a Debt), `expense-amount` (a new monthly amount for an Expense) and `contribution-amount` (a new monthly contribution for an Account). Examples: "+$200/month extra on the mortgage", "cut dining out by $150/month", "raise the 401(k) contribution to $650/month".
  - **PreTaxDeduction**: add this sentence: "In the FinancialProfile, 401(k) and payroll HSA contributions are entered once, on the Account, and the PreTaxDeductions are derived from them."

## Scope

### In scope

- `src/schemas/`: the FinancialProfile schema and its parts, Changes and Scenarios, Start month, and the Backup envelope. Types come from `z.infer`.
- Rename `grossMonthlyPay` to `grossMonthlyIncome` in the growth engine, its schema, tests and fixture.
- `src/engine/profileInputs.ts`: `toTaxInput`, `toGrowthInput` and `toDebtInput`, for the Baseline.
- `src/db/`: Dexie version 2 with a data upgrade, a transactional `update()` on the repository, functions that remove a Debt, Expense or Account with everything that points to it, Backup creation and reading, and `requestPersistentStorage()`.
- The onboarding screen keeps its look and behavior. Only its code changes, to read and write the new profile.
- Docs: Glossary changes and draft ADR 0020 (Proposed).

### Out of scope

- New screens or copy, including the download button, file picker, restore confirmation and backup reminders.
- A Zustand store. Persisted data is never copied into Zustand (ADR 0008), and no screen needs drafts yet.
- Applying a Scenario's Changes to a simulation, and the growth worker (ADR 0011).
- Deriving Nodes and Flows for the Sankey, and computing the Horizon from birth year and target age.
- Asset appreciation or depreciation (open question in product.md §7).
- Removing an Earner. Their 401(k) must first be assigned to someone else, which needs a screen.
- Moving the Start month forward, more than one Scenario, several profiles, and app settings such as the OnboardingPath.
- Encrypting Backups, merging a Backup into the current profile, and keeping an undo copy after a restore.

## Acceptance criteria

Amounts are Cents, rates are bps, and Periods are 0-based. **`sampleProfile`** is the test profile in `src/schemas/__fixtures__/profile.ts`, listed in full in plan.md. Golden IDs refer to the fixtures of specs 001–003.

**One gross-pay field**

- **AC-1**: `grossMonthlyPay` appears nowhere in `src/`. An `AccountGrowthInput` uses `grossMonthlyIncome`, still required when the Account has an EmployerMatch. Every golden value of spec 003 is unchanged.

**FinancialProfile schema**

- **AC-2**: `FinancialProfileSchema.parse(sampleProfile)` returns a deep-equal profile. It contains `startMonth`, an optional `birthYear`, `earners`, `otherIncomes`, `expenses`, `debts`, `accounts`, `assets`, `assumptions` and `scenarios`.
- **AC-3**: The schema accepts exactly:
  - ids that are UUIDs, and names of 1–60 characters after trimming;
  - `startMonth` from `2000-01` to `2099-12`, and `birthYear` an integer 1900–2100;
  - every amount a non-negative Cents;
  - an ExpenseCategory from the 10 values;
  - `targetAge` an integer 18–100;
  - Debts, Accounts, growth Assumptions, FilingStatus, state tax rate and TaxOverrides within the limits of specs 001–003.
- **AC-4**: List sizes are capped: 1–2 Earners, and at most 20 OtherIncomes, 100 Expenses, 20 Debts, 20 Accounts, 20 Assets, 1 Scenario and 50 Changes per Scenario. One item more is rejected.
- **AC-5**: Missing Assumptions parse as `inflationBps` 300, `runs` 1,000, `blockYears` 5, `filingStatus` `single`, `stateTaxRateBps` 0, `taxOverrides` `{}` and `targetAge` 67. A missing `birthYear` or `contributionGrowthBps` stays missing.
- **AC-6**: Every id is unique within the profile. Every link must point to an existing item: an Account's `earnerId`, an Asset's `debtId`, and a Change's `debtId`, `expenseId` or `accountId`. Otherwise the profile is rejected.
- **AC-7**: A `401k` or `roth-401k` must have an `earnerId`. An `hsa` may have one, which means it is funded through payroll. Every other AccountType must not have one.
- **AC-8**: For each Earner, the derived PreTaxDeductions can't be more than `grossMonthlyIncome`:
  - `retirement` = the contributions of the `401k` Accounts linked to the Earner;
  - `cafeteria` = the contributions of the `hsa` Accounts linked to the Earner + the Earner's `benefitPremiums`.
- **AC-9**: A Change is one of `extra-payment` (`debtId` and an ExtraPayment), `expense-amount` (`expenseId`, `fromPeriod`, `monthlyAmount`) or `contribution-amount` (`accountId`, `fromPeriod`, `monthlyContribution`). New amounts are in the Start month's dollars, like the amounts they replace.

**Engine inputs**

- **AC-10** (tax G2): `toTaxInput(sampleProfile)` has one Earner with `grossMonthlyIncome` 800,000, `retirement` 50,000 and `cafeteria` 20,000 (15,000 HSA + 5,000 premiums). `estimateTaxes` then gives `federal` 87,017, `socialSecurity` 48,360, `medicare` 11,310, `state` 0 and `takeHomePay` 583,313.
- **AC-11** (growth G4): For a profile with one Earner at 500,000 and G4's Account, `toGrowthInput` with Horizon 12 and seed 1 equals G4's parsed input, and `simulateGrowth` returns G4's expected values. For `sampleProfile`, the EmployerMatch in Period 0 is 24,000 (50% of 6% of 800,000).
- **AC-12** (debt G1, G10): `toDebtInput` for `sampleProfile`'s mortgage and credit card, with Horizon 600, gives `totalInterest` 23,167,704 with 360 `periodsToPayoff`, and 888,694 with 234.
- **AC-13**: For every valid profile, each function returns an input that its engine's schema accepts, and mutates nothing. The TaxInput's total gross equals the Earners' total gross. Accounts keep their order. Changing OtherIncomes, Expenses, or a `roth-401k` or `roth-ira` contribution never changes the TaxInput. Scenarios never change any of the three inputs.

**Storage**

- **AC-14**: Given a database at version 1 holding `{ grossMonthlyIncome: 500,000, monthlyHousingExpense: 150,050 }`, when the app opens it in December 2026, then `load()` returns a valid FinancialProfile with:
  - `startMonth` `2026-12` and no `birthYear`;
  - one Earner named "You" with `grossMonthlyIncome` 500,000 and `benefitPremiums` 0;
  - one Expense named "Housing" in category `housing` with 150,050;
  - the default Assumptions of AC-5, and every other list empty.
- **AC-15**: The database version equals `PROFILE_SCHEMA_VERSION` (2). `src/db/migrations/v1.ts` is unchanged.
- **AC-16**: `load()` and `save()` behave as before: `null` when empty, validation on every read and write, and a single stored profile. `update(change)` reads the current profile (or `null`), applies `change`, validates and saves the result in one transaction, and returns it.
- **AC-17**: The onboarding screen shows the same labels, messages and amounts as before. On a new device, saving creates a profile like the one in AC-14. On an existing profile, it changes only the first Earner's `grossMonthlyIncome` and the first `housing` Expense. The existing e2e test passes unchanged.
- **AC-18**: `removeDebt`, `removeExpense` and `removeAccount` return a new valid profile without that item and without any Change that points to it. `removeDebt` also clears the `debtId` of the Asset it financed. For `sampleProfile`, removing the mortgage leaves 1 Debt and 2 Changes, and the home stays without a `debtId`.

**Backup**

- **AC-19**: `createBackup(profile, exportedAt)` returns JSON with `app` `"finxo"`, `schemaVersion` 2, `exportedAt` as an ISO 8601 UTC time, and `profile`. For every valid profile with at most 1,000 runs, reading that Backup returns a deep-equal profile and no adjustments.
- **AC-20**: `readBackup(file)` only validates: it writes nothing and makes no network request. Restoring is `profileRepository.save(result.profile)`, which replaces the current profile in one write.
- **AC-21**: A Backup with `runs` from 1,001 to 10,000 is read with `runs` 1,000, and the result lists the adjustment `{ kind: 'runs-lowered', from, to: 1,000 }`. Everything else is unchanged.
- **AC-22**: A file that can't be restored gives a result with one reason and never an exception: `too-large` (more than 1,048,576 bytes, decided before the file is read), `not-a-backup`, `newer-version` or `invalid-profile`.
- **AC-23**: The Backup of a profile with every list full and every name 60 characters long is under 1,048,576 bytes, so every export can be read back.

**Browser storage and docs**

- **AC-24**: `requestPersistentStorage()` returns `true` if storage is already persistent or the browser grants it, and `false` otherwise. Nothing in the app calls it yet.
- **AC-25**: product.md's Glossary contains the new and changed terms exactly as above, and `docs/decisions/0020-unified-financial-profile-and-backup.md` exists with `Status: Proposed`.

## Edge cases

- **EC-1**: One Earner with gross 0 and every other list empty → valid. `toGrowthInput` returns `null`, because there is no Account to grow.
- **EC-2**: Amounts up to the largest safe integer → accepted, and validation never throws. If a simulation then leaves the safe-integer range, the engine throws a `RangeError`, as in specs 001–003.
- **EC-3**: Derived PreTaxDeductions exactly equal to gross → accepted. One Cent more → rejected.
- **EC-4**: A `roth-401k` contribution above gross → accepted. It isn't a PreTaxDeduction, and affordability isn't checked.
- **EC-5**: Two Earners with a FilingStatus other than `married-filing-jointly` → rejected.
- **EC-6**: A `birthYear` after the Start month's year → rejected. A `targetAge` the user has already passed → accepted; the Projection spec handles it.
- **EC-7**: `startMonth` `2026-13`, `2026-1`, `26-12` or `1999-12` → rejected.
- **EC-8**: A name with spaces around it is trimmed. An empty or blank name, or one of 61 characters → rejected. A name such as `<b>Rent</b>` is kept as plain text.
- **EC-9**: Two Assets linked to the same Debt → rejected, because Equity would subtract that Debt twice.
- **EC-10**: Two `expense-amount` Changes for the same Expense, or two `contribution-amount` Changes for the same Account, from the same Period → rejected. From different Periods → accepted. Several ExtraPayments on one Debt → accepted (they add up, spec 002).
- **EC-11**: A `contribution-amount` Change that would push PreTaxDeductions above gross → accepted here. The scenario spec checks it when it applies Changes.
- **EC-12**: An invalid version 1 row → left untouched by the migration, and `load()` throws `StoredProfileInvalidError`. A database with no row → `load()` returns `null`.
- **EC-13**: A version 1 row with housing 0 → a Housing Expense of 0.
- **EC-14**: `update()` whose function throws or returns an invalid profile → rejected, and the stored profile is unchanged.
- **EC-15**: 20 `update()` calls started at the same time, each adding one Expense → all 20 are saved.
- **EC-16**: Removing an id that doesn't exist → an equal profile. Removing the target of a Scenario's only Change → the Scenario stays, with no Changes.
- **EC-17**: A file of exactly 1,048,576 bytes passes the size check. One byte more → `too-large`.
- **EC-18**: An empty file, broken JSON, 100,000 nested brackets, `null`, a JSON list, or another app's JSON → `not-a-backup`.
- **EC-19**: `schemaVersion` 3 → `newer-version`, whatever the rest of the file contains. `schemaVersion` 1 → `not-a-backup`, because version 1 had no export.
- **EC-20**: Unknown keys and `__proto__` in a file → dropped. A missing `profile` → `invalid-profile`.
- **EC-21**: `runs` 1,000 → no adjustment. `runs` 1,001 → 1,000 with an adjustment. `runs` 99 or 10,001 → `invalid-profile`, because the app can't have written them.
- **EC-22**: A browser without `navigator.storage`, or one where the request fails → `requestPersistentStorage()` returns `false` and never throws.
- **EC-23**: On the onboarding screen, a gross income below the profile's derived PreTaxDeductions → nothing is saved, and the existing "Could not save. Please try again." message appears.
- **EC-24**: On the onboarding screen, a profile with no `housing` Expense → the form shows 0.00, and saving adds a Housing Expense.

## Copy and education constraints

This spec ships no new screen copy. Schema error messages are plain sentences in the style of the existing ones. Constraints for the later UI specs:

- **Defaults are Assumptions, not facts.** FilingStatus `single`, state tax 0%, target age 67 and inflation 3% must be visible and editable next to any estimate that uses them. State tax 0% understates taxes in most states, so ask for it early.
- **OtherIncome** must be labeled as "after tax".
- **Restoring replaces everything.** Ask for confirmation first, and say when the Backup was exported.
- **A lowered run count must be shown**, for example: "This backup used 5,000 simulation runs. Finxo lowered it to 1,000 to keep the app fast."
- **A Backup is not encrypted.** Say that anyone who opens the file can read the user's finances.
- Suggested messages: `too-large` "This file is too large to be a Finxo backup."; `not-a-backup` "This isn't a Finxo backup file."; `newer-version` "This backup comes from a newer version of Finxo. Reload the app and try again."; `invalid-profile` "This backup is damaged or was edited, so it can't be restored."
- Candidate GlossaryTerms: gross pay, pre-tax, payroll HSA, benefit premium, equity.

## Decisions log

- Q: Which income? → A: Earners, plus OtherIncomes entered after tax. (user)
- Q: Where does a 401(k) or HSA contribution live? → A: Once, on the Account. PreTaxDeductions are derived. The Earner stores only benefit premiums. (user)
- Q: Include Assets, which weren't in the request? → A: Yes, with a market value and an optional link to a Debt. (user)
- Q: Which Changes? → A: ExtraPayment, new Expense amount, new Account contribution. (user)
- Q: What does "store" mean? → A: The Dexie repository only. No Zustand store. (user)
- Q: Today's saved data and onboarding screen? → A: Migrate the data and keep the screen. (user)
- Q: Runs above the cap on import? → A: Lower to 1,000 and report it. (user)
- Q: How many Scenarios? → A: A list capped at 1. (user)
- Q: How is time anchored? → A: The profile stores a Start month. (user)
- Q: Name of the unified field? → A: `grossMonthlyIncome`. (user)
- Q: Engine input functions in this spec? → A: Yes, all three. (user)
- Q: How are Expenses described? → A: Name, amount and one of 10 ExpenseCategories. (user)
- Q: Values not entered yet? → A: Defaults as visible Assumptions. Birth year stays optional. (user)
- Q: Deleting an item that a Change points to? → A: Remove both together. Links to nothing are rejected. (user)
- Q: Restore? → A: Validate first, then replace in a separate step. No undo copy. (user)
- Q: Persistent storage? → A: Add the function but don't call it. (user)
- Proposed by Claude and confirmed by the user in the scope summary:
  - UUID ids, names of 1–60 characters, the list caps, and the 1 MB file limit;
  - the rules for `earnerId`, and PreTaxDeductions limited to gross pay;
  - an invalid version 1 row stays untouched, and a newer file has its own reason;
  - more than 10,000 runs makes a file invalid;
  - the out-of-scope list.
- Chosen by Claude while writing, and open to change at review:
  - the field limits for `startMonth`, `birthYear` and `targetAge`;
  - one Asset per Debt (EC-9) and no two Changes for the same target and Period (EC-10);
  - amounts in Changes are in the Start month's dollars (AC-9);
  - no upper limit on amounts beyond the safe-integer range (EC-2);
  - the names "You" and "Housing" for migrated items;
  - today's two-field schema lives on as `QuickStartSchema`, the shape of the onboarding form.
