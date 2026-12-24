# 004. Tasks

Each task is one red → green → refactor cycle, touches about 3 files or fewer and ends with `pnpm check` green. T2, T3 and T15 touch more, because a shared type or field changes everywhere at once.
Order: glossary/ADR → schemas → engine → db → UI wiring → Backup. There are no worker tasks and no new e2e specs.

`sampleProfile` and `profileArbitrary` are described in plan.md "Tests". Golden IDs refer to the existing fixtures of specs 001–003.

- [x] **T1** [AC-25] Update the Glossary and draft ADR 0020
  - Test first: none (docs only).
  - Implement:
    - `docs/product.md` §3: add Start month, OtherIncome, Expense, ExpenseCategory and Backup. Change FinancialProfile, Change and PreTaxDeduction, exactly as in spec.md.
    - `docs/decisions/0020-unified-financial-profile-and-backup.md`: the draft text from plan.md "ADR impact".
  - Done when: both files match spec.md and plan.md, no existing ADR is touched, and `pnpm check` is green.
  - Done: `docs/product.md`, `docs/decisions/0020-unified-financial-profile-and-backup.md`

- [x] **T2** [AC-1] Rename `grossMonthlyPay` to `grossMonthlyIncome` in the growth engine **⚠ needs approval** (fixture)
  - Test first: rename the field in `src/schemas/growth.test.ts` and `src/engine/growth/simulateGrowth.test.ts`. They fail until the schema and engine follow.
  - Golden: `src/engine/__fixtures__/growth.ts`: rename the input key in G4, G5, G8 and G9 only. Expected values stay as they are. Reference: the script in spec 003. The existing property tests also cover the rename.
  - Implement: `src/schemas/growth.ts`, `src/engine/growth/simulateGrowth.ts`
  - Done when: `grossMonthlyPay` appears nowhere in `src/`, and the fixture's diff shows 4 renamed keys and nothing else.
  - Done: `src/schemas/growth.ts`, `src/schemas/growth.test.ts`, `src/engine/growth/simulateGrowth.ts`, `src/engine/growth/simulateGrowth.test.ts`, `src/engine/__fixtures__/growth.ts` (approved)

- [x] **T3** [AC-17] Move today's two-field schema to `QuickStartSchema`
  - Test first: move `src/schemas/profile.test.ts` to `src/schemas/quickStart.test.ts` with every case kept, importing `QuickStartSchema`.
  - Implement: move `src/schemas/profile.ts` to `src/schemas/quickStart.ts`. Update the imports in `src/db/profileRepository.ts` and its test, `src/features/onboarding/onboardingFormSchema.ts` and `OnboardingScreen.tsx`.
  - Done when: nothing exports `FinancialProfileSchema` any more, and no test case was lost or changed.
  - Done: `src/schemas/quickStart.ts` and its test (moved from `profile.ts`), `src/db/profileRepository.ts` and its test, `src/features/onboarding/onboardingFormSchema.ts`, `src/features/onboarding/OnboardingScreen.tsx`

- [x] **T4** [AC-3, EC-7, EC-8] Add the Start month, id and name schemas
  - Test first:
    - `src/schemas/period.test.ts`: accepts `2000-01`, `2026-12` and `2099-12`; rejects `2026-13`, `2026-00`, `2026-1`, `26-12`, `1999-12` and `2100-01`.
    - `src/schemas/item.test.ts`: accepts a UUID and rejects `''`, `'1'` and a number. Trims names; rejects blank names and 61 characters; accepts 60 characters and `<b>Rent</b>` unchanged.
  - Implement: `src/schemas/period.ts`, `src/schemas/item.ts`
  - Done when: tests pass.
  - Done: `src/schemas/period.ts`, `src/schemas/item.ts`, and their tests

- [x] **T5** [AC-3, AC-7, EC-2, EC-4] Add the profile item schemas
  - Test first: `src/schemas/profileItems.test.ts`:
    - Earner, OtherIncome, Expense and Asset accept amounts of 0 and the largest safe integer, and reject −1, 1.5 and strings;
    - all 10 ExpenseCategories parse, and `'rent'` is rejected;
    - both forms of Debt keep `id` and `name`, and an amortized payment that doesn't cover the interest is still rejected (the refinement survives `.extend()`);
    - `earnerId` is required on `401k` and `roth-401k`, optional on `hsa`, and rejected on `ira`, `roth-ira`, `brokerage` and `savings`;
    - an EmployerMatch on an `ira` is still rejected;
    - `preTaxKind` for all 7 AccountTypes, and for an `hsa` with and without an `earnerId`.
  - Implement: `src/schemas/profileItems.ts`
  - Done when: tests pass, and `debt.ts` and `account.ts` are unchanged.
  - Done: `src/schemas/profileItems.ts`, `src/schemas/profileItems.test.ts`

- [x] **T6** [AC-4, AC-9, EC-10] Add the Change and Scenario schemas
  - Test first: `src/schemas/scenario.test.ts`:
    - the three kinds parse, and an unknown kind is rejected;
    - Period 599 is accepted and 600 rejected;
    - 0 and 50 Changes are accepted and 51 rejected;
    - two `expense-amount` or two `contribution-amount` Changes for the same target and Period are rejected, and accepted from different Periods;
    - two ExtraPayments on one Debt from the same Period are accepted.
  - Implement: `src/schemas/scenario.ts`
  - Done when: tests pass.
  - Done: `src/schemas/scenario.ts`, `src/schemas/scenario.test.ts`

- [x] **T7** [AC-2, AC-3, AC-4, AC-5, EC-1] Add the FinancialProfile structure, caps and defaults
  - Test first: `src/schemas/profile.test.ts`:
    - `sampleProfile` parses to a deep-equal profile;
    - empty Assumptions give exactly the defaults of AC-5, with no `contributionGrowthBps` key;
    - a missing `birthYear` stays missing; 1900 and 2100 are in range for the field itself, 1899 and 2101 are not;
    - `targetAge` 18 and 100 are accepted, 17 and 101 rejected;
    - each list is accepted at its cap and rejected one above it; 0 Earners are rejected;
    - one Earner with gross 0 and every other list empty is accepted;
    - unknown keys are dropped.
  - Implement: `src/schemas/profile.ts`, `src/schemas/__fixtures__/profile.ts`
  - Done when: tests pass.
  - Done: `src/schemas/profile.ts`, `src/schemas/profile.test.ts`, `src/schemas/__fixtures__/profile.ts`

- [x] **T8** [AC-6, AC-8, EC-2, EC-3, EC-4, EC-5, EC-6, EC-9, EC-11] Check links and pre-tax limits across the profile
  - Test first: `src/schemas/profile.test.ts`:
    - a repeated id is rejected, also between different lists;
    - a dangling `earnerId`, Asset `debtId`, and each Change target is rejected, with the issue's path pointing at the item;
    - PreTaxDeductions equal to gross are accepted and one Cent more is rejected, counting `401k`, payroll `hsa` and `benefitPremiums`, separately for each Earner;
    - a `roth-401k` contribution above gross, a non-payroll `hsa`, and a `contribution-amount` Change above gross are accepted;
    - two Earners are accepted only with `married-filing-jointly`;
    - a `birthYear` after the Start month's year is rejected, and a `targetAge` already passed is accepted;
    - two Assets on one Debt are rejected;
    - amounts at the largest safe integer give a result, never an exception;
    - property: every profile from `profileArbitrary` parses to itself.
  - Implement: `src/schemas/profile.ts`, `src/schemas/__fixtures__/profileArbitrary.ts`
  - Done when: tests pass, and `sampleProfile` still parses.
  - Done: `src/schemas/profile.ts`, `src/schemas/profile.test.ts`, `src/schemas/__fixtures__/profileArbitrary.ts`

- [x] **T9** [AC-10, AC-13] Derive the TaxInput from a profile
  - Test first: `src/engine/profileInputs.test.ts`:
    - golden: `toTaxInput(sampleProfile)` equals the input of G2 in `src/engine/__fixtures__/tax2026.ts`, and `estimateTaxes` returns G2's expected values. Reference: IRS Rev. Proc. 2025-32 and the SSA wage base.
    - two Earners each get only their own Accounts' deductions;
    - property: the result parses with `TaxInputSchema`; total gross and total deductions match the profile; OtherIncomes, Expenses, Roth contributions and Scenarios don't affect it; nothing is mutated.
  - Implement: `src/engine/profileInputs.ts`
  - Done when: tests pass, and the file passes the engine import boundary.
  - Done: `src/engine/profileInputs.ts`, `src/engine/profileInputs.test.ts`

- [x] **T10** [AC-11, AC-13, EC-1] Derive the growth input from a profile
  - Test first: `src/engine/profileInputs.test.ts`:
    - golden: a profile built from G4 in `src/engine/__fixtures__/growth.ts` gives G4's parsed input, and `simulateGrowth` returns G4's expected rows. Reference: the script in spec 003.
    - `sampleProfile`: the EmployerMatch in Period 0 is 24,000, and only the 401(k) carries `grossMonthlyIncome`;
    - no Accounts → `null`;
    - property: the result parses with `GrowthSimulationInputSchema`; Accounts keep their order; Scenarios don't affect it; nothing is mutated.
  - Implement: `src/engine/profileInputs.ts`
  - Done when: tests pass.
  - Done: `src/engine/profileInputs.ts`, `src/engine/profileInputs.test.ts`

- [x] **T11** [AC-12, AC-13] Derive the debt input from a profile
  - Test first: `src/engine/profileInputs.test.ts`:
    - golden: `sampleProfile`'s two Debts give the inputs and totals of G1 and G10 in `src/engine/__fixtures__/debts.ts`. Reference: the exact-rational script in spec 002.
    - property: for every Debt of a generated profile, the result parses with `DebtSimulationInputSchema`, has no ExtraPayments and no `id` or `name`, and nothing is mutated.
  - Implement: `src/engine/profileInputs.ts`
  - Done when: tests pass.
  - Done: `src/engine/profileInputs.ts`, `src/engine/profileInputs.test.ts`

- [x] **T12** [AC-16, EC-14, EC-15] Add a transactional `update()` to the repository
  - Test first: `src/db/profileRepository.test.ts` (still on the two-field shape):
    - passes `null` when nothing is saved, then the saved profile;
    - returns what it saved;
    - a function that throws or returns invalid data rejects, and the stored profile is unchanged;
    - 20 updates started together, each adding 1 Cent to housing, add 20 Cents.
  - Implement: `src/db/profileRepository.ts`
  - Done when: tests pass, and the existing repository tests are unchanged.
  - Done: `src/db/profileRepository.ts`, `src/db/profileRepository.test.ts`

- [x] **T13** [AC-17, EC-24] Map the onboarding answers to a profile
  - Test first:
    - `src/lib/startMonth.test.ts`: `startMonthOf` for January, December and the last minute of a month, in local time.
    - `src/features/onboarding/quickStartProfile.test.ts`: with `null`, creates the profile of AC-14; with `sampleProfile`, changes only the first Earner's gross and the first `housing` Expense; adds a Housing Expense when there is none; `quickStartAnswers` returns what was applied, and housing 0 when there is no `housing` Expense.
  - Implement: `src/lib/startMonth.ts`, `src/features/onboarding/quickStartProfile.ts`
  - Done when: tests pass. The screen doesn't use these yet.
  - Done: `src/lib/startMonth.ts`, `src/features/onboarding/quickStartProfile.ts`, and their tests

- [x] **T14** [AC-14, EC-12, EC-13] Write migration v2 **⚠ needs approval** (migration)
  - Test first: `src/db/v2.test.ts`:
    - `upgradeProfileV1` returns exactly the profile of AC-14, and it parses with `FinancialProfileSchema`;
    - housing 0 gives an Expense of 0;
    - a string amount, a fraction, a negative amount, a missing field, `null` and `undefined` return `null`.
  - Implement: `src/db/migrations/v2.ts`, with no import from `src/`.
  - Done when: tests pass, `v1.ts` is unchanged, and `v2` isn't registered yet.
  - Done: `src/db/migrations/v2.ts` (approved), `src/db/v2.test.ts`

- [x] **T15** [AC-14, AC-15, AC-16, AC-17, EC-12, EC-23, EC-24] Switch the database, repository and onboarding screen to the new profile
  - Test first:
    - `src/db/v2.test.ts`: a version 1 database with a valid row, with an invalid row and with no row, each reopened with `createFinxoDb` in December 2026, gives AC-14's profile, `StoredProfileInvalidError` (with the row unchanged) and `null`. `db.verno` equals `PROFILE_SCHEMA_VERSION`.
    - `src/db/profileRepository.test.ts`: the same cases on `sampleProfile`. The concurrency case now adds 20 Expenses.
    - `src/features/onboarding/OnboardingScreen.test.tsx`: the same visible checks, with stored data checked in the new shape. Two new cases: saving keeps the rest of `sampleProfile`, and a gross below the PreTaxDeductions shows "Could not save. Please try again." and saves nothing.
  - Implement: `src/db/database.ts`, `src/db/profileRepository.ts`, `src/features/onboarding/OnboardingScreen.tsx`
  - Done when: `pnpm check` is green, and `pnpm test:e2e` passes with `tests/e2e/smoke.spec.ts` unchanged.
  - Done: `src/db/database.ts`, `src/db/profileRepository.ts`, `src/features/onboarding/OnboardingScreen.tsx`, `src/db/v2.test.ts`, `src/db/profileRepository.test.ts`, `src/features/onboarding/OnboardingScreen.test.tsx`

- [x] **T16** [AC-18, EC-16] Remove a Debt, Expense or Account with everything that points to it
  - Test first: `src/db/removeFromProfile.test.ts`:
    - `sampleProfile` without its mortgage has 1 Debt and 2 Changes, and the home has no `debtId`;
    - removing "Dining out" or the 401(k) also removes its Change;
    - removing the target of the only Change leaves a Scenario with no Changes;
    - an unknown id gives an equal profile;
    - property: after removing any item from a generated profile, the result is valid, its id appears nowhere, and the input isn't mutated.
  - Implement: `src/db/removeFromProfile.ts`
  - Done when: tests pass.
  - Done: `src/db/removeFromProfile.ts`, `src/db/removeFromProfile.test.ts`

- [x] **T17** [AC-19, AC-20, AC-23] Create a Backup and read it back
  - Test first: `src/db/backup.test.ts`:
    - `createBackup(sampleProfile, …)` has the four envelope fields, `schemaVersion` equal to `PROFILE_SCHEMA_VERSION`, and the given time in UTC;
    - property: reading a created Backup returns a deep-equal profile, the same `exportedAt` and no adjustments;
    - reading leaves the stored profile unchanged, and saving the result replaces it;
    - a profile with every list full and 60-character names made of characters that JSON escapes stays under `MAX_BACKUP_BYTES`.
  - Implement: `src/schemas/backup.ts`, `src/db/backup.ts`
  - Done when: tests pass, and neither file makes a network request.
  - Done: `src/schemas/backup.ts`, `src/db/backup.ts`, `src/db/backup.test.ts`

- [x] **T18** [AC-21, AC-22, EC-17, EC-18, EC-19, EC-20, EC-21] Refuse bad files and lower the run count
  - Test first: `src/db/backup.test.ts`:
    - 1,048,577 bytes → `too-large`, and the file's `text()` is never called; 1,048,576 bytes passes the size check;
    - an empty file, broken JSON, 100,000 nested brackets, `null`, a list, another `app`, `schemaVersion` 1 and a missing `exportedAt` → `not-a-backup`;
    - `schemaVersion` 3 with an unknown shape → `newer-version`;
    - a missing profile, a dangling link, a list above its cap, and `runs` 99 or 10,001 → `invalid-profile`;
    - `runs` 1,000 → no adjustment; 1,001 and 10,000 → 1,000 with `runs-lowered` and the original number, and nothing else changed;
    - unknown keys and `__proto__` are dropped, and the result's prototype is `Object.prototype`.
  - Implement: `src/db/backup.ts`
  - Done when: tests pass, and no input makes `readBackup` reject.
  - Done: `src/db/backup.ts`, `src/db/backup.test.ts`

- [x] **T19** [AC-24, EC-22] Add `requestPersistentStorage()`
  - Test first: `src/db/persistentStorage.test.ts`: already persistent → `true` without asking again; granted → `true`; denied → `false`; no storage API, no `persist` method, and a rejected request → `false`.
  - Implement: `src/db/persistentStorage.ts`
  - Done when: tests pass, and no app code calls it.
  - Done: `src/db/persistentStorage.ts`, `src/db/persistentStorage.test.ts`
