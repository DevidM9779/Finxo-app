# 004. Plan

## Approach

Build the new schema next to the old one, then switch over in one task, so `pnpm check` stays green throughout.

1. Rename the growth engine's field, and move today's two-field schema to `QuickStartSchema`. This frees the name `FinancialProfileSchema`.
2. Build the new schema from the existing Debt, Account, tax and growth schemas.
3. Add the engine input functions, the repository's `update()`, the migration and the onboarding mapping, each on its own.
4. Switch the database, repository and screen to the new profile (T15).
5. Add removal, Backup and persistent storage on top.

**One document.** The whole FinancialProfile, Scenarios included, is one row in `profiles` under the key `'current'` (ADR 0015). One Zod parse can then check every link, and every save is a single atomic write.

**One version number.** `PROFILE_SCHEMA_VERSION` equals the Dexie version and is written into each Backup. When version 3 arrives, its pure upgrade function converts both the stored row and version 2 Backups.

**Migrations are frozen.** `v2.ts` imports nothing from `src/schemas/` or the rest of the app, because those files keep changing. It carries its own copy of the version 1 shape and the version 2 output.

## Schemas (src/schemas)

`growth.ts`: rename `grossMonthlyPay` to `grossMonthlyIncome` in `AccountGrowthInputSchema`, its refinement path and its message ("An employer match needs the gross monthly income.").

`quickStart.ts` (new): today's two-field schema, moved from `profile.ts` as `QuickStartSchema`. Its tests move with it, with the same cases.

`period.ts`: add `StartMonthSchema`, a string matching `/^20\d{2}-(0[1-9]|1[0-2])$/`.

`item.ts` (new): `ItemIdSchema = z.uuid()` and `ItemNameSchema = z.string().trim().min(1).max(60)`.

`profileItems.ts` (new):

| Schema                 | Fields                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `ProfileEarnerSchema`  | `id`, `name`, `grossMonthlyIncome`, `benefitPremiums`                                                                    |
| `OtherIncomeSchema`    | `id`, `name`, `monthlyAmount`                                                                                            |
| `ExpenseSchema`        | `id`, `name`, `category`, `monthlyAmount`                                                                                |
| `ProfileDebtSchema`    | discriminated union on `form`: `RevolvingDebtSchema.extend({ id, name })` and `AmortizedDebtSchema.extend({ id, name })` |
| `ProfileAccountSchema` | `AccountSchema.extend({ id, name, earnerId: ItemIdSchema.optional() })`, refined by AC-7                                 |
| `AssetSchema`          | `id`, `name`, `marketValue`, `debtId` optional                                                                           |

- In Zod 4, `.extend()` keeps a schema's existing refinements and throws only when a key overlaps. None of these keys overlap (checked in `node_modules/zod/v4/core/util.js`).
- `preTaxKind(account): 'retirement' | 'cafeteria' | null` is exported from this file: `401k` → `retirement`, `hsa` with an `earnerId` → `cafeteria`, anything else → `null`. The schema rule (AC-8) and the engine both use it, so the classification exists once. It lives in `schemas/` because schemas may import only `engine/money` from the engine (ADR 0015).

`scenario.ts` (new): `ChangeSchema`, a discriminated union on `kind`, each with an `id`:

- `{ kind: 'extra-payment', debtId, extraPayment: ExtraPaymentSchema }`
- `{ kind: 'expense-amount', expenseId, fromPeriod: PeriodSchema, monthlyAmount }`
- `{ kind: 'contribution-amount', accountId, fromPeriod: PeriodSchema, monthlyContribution }`

`ScenarioSchema = { id, name, changes }`, with at most 50 Changes, refined by EC-10.

`profile.ts` (rewritten):

- `AssumptionsSchema = GrowthAssumptionsSchema.extend({ filingStatus, stateTaxRateBps, taxOverrides, targetAge })`, with the defaults of AC-5. The tax year isn't stored: it comes from the engine's table (ADR 0017).
- `FinancialProfileSchema`: the object of AC-2 with the caps of AC-4, plus one `superRefine` for AC-6, AC-8, EC-5, EC-6 and EC-9. Each issue has a `path` to the item at fault.
- **Sums inside refinements use plain number addition, not `addCents`**, which throws outside the safe range. Validation must never throw (EC-2). `EarnerSchema` already does this.

`backup.ts` (new):

- `BackupHeaderSchema = z.object({ app: z.literal('finxo'), schemaVersion: z.int().min(2) })`
- `BackupSchema = BackupHeaderSchema.extend({ exportedAt: z.iso.datetime(), profile: z.unknown().optional() })`. The profile is parsed separately, so that each failure gets its own reason.

Unknown keys are dropped everywhere, which is Zod's default.

## Engine (src/engine)

`profileInputs.ts` (new, next to `money.ts`). It covers the Baseline only and does no rounding: every amount is copied or added with `addCents`.

```ts
/** Household TaxInput, with PreTaxDeductions derived from the Accounts. */
toTaxInput(profile: FinancialProfile): TaxInput;

/** Every Account in profile order, or null when there are none. */
toGrowthInput(
  profile: FinancialProfile,
  options: { horizonPeriods: number; seed: number },
): GrowthSimulationInput | null;

/** One Debt with no ExtraPayments. */
toDebtInput(debt: ProfileDebt, horizonPeriods: number): DebtSimulationInput;
```

- `toGrowthInput` passes `grossMonthlyIncome` only for Accounts with an EmployerMatch, taken from the linked Earner.
- Outputs hold only the fields of the engine's own schema, so `id`, `name` and links are left out.
- `simulateGrowth.ts`: rename the field. No math changes.

## Persistence (src/db)

**`migrations/v2.ts` (new, ⚠ needs approval)**

- `upgradeProfileV1(row: unknown, startMonth: string): unknown` is pure. It returns the version 2 profile of AC-14, or `null` if the row isn't a valid version 1 profile.
- `v2(db)` calls `db.version(2).stores({ profiles: '' }).upgrade(…)`. The upgrade reads the `'current'` row, converts it with the current local month, and writes it back only if the result isn't `null` (EC-12). The object store itself doesn't change.
- The two new items get fixed UUID constants. They only have to be unique within the profile, and constants keep the upgrade deterministic.

**`database.ts`**: register `v2`, and export `PROFILE_SCHEMA_VERSION = 2`.

**`profileRepository.ts`**: validate with the new schema, and add:

```ts
update(change: (current: FinancialProfile | null) => FinancialProfile): Promise<FinancialProfile>;
```

It runs in one Dexie `rw` transaction. `change` is synchronous, so the transaction can't close early.

**`removeFromProfile.ts`** (new): `removeDebt`, `removeExpense` and `removeAccount`, each `(profile, id) => FinancialProfile`. Screens use them through `update()`.

**`backup.ts`** (new):

```ts
export const MAX_BACKUP_BYTES = 1_048_576;
export const MAX_IMPORTED_RUNS = 1_000;

createBackup(profile: FinancialProfile, exportedAt: Date): string;
readBackup(file: Blob): Promise<BackupReadResult>;

type BackupReadResult =
  | { ok: true; profile: FinancialProfile; exportedAt: string; adjustments: BackupAdjustment[] }
  | { ok: false; reason: 'too-large' | 'not-a-backup' | 'newer-version' | 'invalid-profile' };
```

`readBackup` checks in this order: `file.size` → `JSON.parse` → header → `schemaVersion` above the current one → full envelope → `FinancialProfileSchema` → lower `runs`. The version check comes before the full envelope, because a newer version may change the envelope.

**`persistentStorage.ts`** (new): `requestPersistentStorage(storage = navigator.storage): Promise<boolean>`. The parameter's type allows `undefined` and missing methods, since older browsers lack them.

## Workers

None. The growth worker comes with the Projection spec.

## UI (src/features, src/ui)

No visual change, so the 375px layout and touch targets stay as they are. Only the onboarding code changes:

- `onboardingFormSchema.ts` pipes into `QuickStartSchema`.
- `quickStartProfile.ts` (new) has two pure functions: `applyQuickStart(current, answers, { startMonth, newId })` and `quickStartAnswers(profile)`.
- `OnboardingScreen.tsx` saves with `profileRepository.update()`, and fills the form and the "Left after housing" amount from `quickStartAnswers`.
- `src/lib/startMonth.ts` (new): `startMonthOf(date: Date)`, in the user's local time zone.

## Files to touch

| Path                                                                 | New/Modify | Why                                   | Protected?                      |
| -------------------------------------------------------------------- | ---------- | ------------------------------------- | ------------------------------- |
| `docs/product.md`                                                    | Modify     | Glossary                              | No                              |
| `docs/decisions/0020-unified-financial-profile-and-backup.md`        | New        | Draft ADR                             | New Proposed ADRs are allowed   |
| `src/schemas/growth.ts`, `growth.test.ts`                            | Modify     | Field rename                          | No                              |
| `src/engine/growth/simulateGrowth.ts`, `simulateGrowth.test.ts`      | Modify     | Field rename                          | No                              |
| `src/engine/__fixtures__/growth.ts`                                  | Modify     | Rename the input key in 4 cases       | **Yes**                         |
| `src/schemas/quickStart.ts`, `quickStart.test.ts`                    | New        | Moved from `profile.ts` and its test  | No                              |
| `src/schemas/period.ts`, `item.ts`, `profileItems.ts`, `scenario.ts` | New/Modify | Parts of the profile                  | No                              |
| `src/schemas/profile.ts`, `backup.ts`                                | New/Modify | FinancialProfile and Backup envelope  | No                              |
| `src/schemas/__fixtures__/profile.ts`, `profileArbitrary.ts`         | New        | `sampleProfile`, fast-check generator | No (only `engine/__fixtures__`) |
| `src/engine/profileInputs.ts`                                        | New        | Engine inputs                         | No                              |
| `src/db/migrations/v2.ts`                                            | New        | Data upgrade                          | **Yes**                         |
| `src/db/database.ts`, `profileRepository.ts`                         | Modify     | Version 2, `update()`                 | No                              |
| `src/db/removeFromProfile.ts`, `backup.ts`, `persistentStorage.ts`   | New        | Removal, Backup, persistent storage   | No                              |
| `src/features/onboarding/*`, `src/lib/startMonth.ts`                 | New/Modify | Same screen on the new profile        | No                              |

Unit tests sit next to each source file. `v2.test.ts` sits in `src/db/`, outside the protected folder.

## Tests

**`sampleProfile`** (every id is a fixed UUID):

| Part        | Content                                                                                                                                                                                       |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Person      | `startMonth` `2026-12`, `birthYear` 1986                                                                                                                                                      |
| Earner      | "You": gross 800,000, `benefitPremiums` 5,000                                                                                                                                                 |
| OtherIncome | "Rental income": 40,000                                                                                                                                                                       |
| Expenses    | "Property tax and insurance" (`housing`) 50,000 · "Groceries" (`groceries`) 60,000 · "Dining out" (`dining`) 45,000                                                                           |
| Debts       | "Home loan": debt G1 (`mortgage`, 20,000,000 at 600 bps, term 360) · "Credit card": debt G10 (`revolving`, 500,000 at 2,400 bps, `minimum`)                                                   |
| Accounts    | "401(k)": 2,500,000, contribution 50,000, allocation 8,000 / 2,000 / 0, one match tier 5,000 on 600, linked to "You"                                                                          |
|             | "HSA": 300,000, contribution 15,000, allocation 0 / 0 / 10,000, linked to "You" · "Roth IRA": 500,000, contribution 10,000, allocation 6,000 / 3,000 / 1,000                                  |
| Assets      | "Home": 32,500,000, linked to "Home loan" · "Car": 1,800,000                                                                                                                                  |
| Assumptions | the defaults of AC-5                                                                                                                                                                          |
| Scenario    | "Debt-free sooner": `extra-payment` recurring 20,000 on "Home loan" from Period 0 · `expense-amount` "Dining out" 30,000 from Period 1 · `contribution-amount` "401(k)" 65,000 from Period 12 |

**Golden cases** (existing fixtures, no new expected values):

- `toTaxInput` → `tax2026.ts` G2 (IRS Rev. Proc. 2025-32, SSA wage base).
- `toGrowthInput` → `growth.ts` G4 (reference script in spec 003).
- `toDebtInput` → `debts.ts` G1 and G10 (exact-rational script and published payments in spec 002).

**Property tests** use `profileArbitrary`, which builds only valid profiles:

- every generated profile parses to itself;
- the engine-input rules of AC-13;
- reading a created Backup returns the same profile (AC-19), generated with `runs` ≤ 1,000;
- removing any item gives a valid profile with no trace of its id (AC-18).

`profileArbitrary.ts` lives in `src/schemas/__fixtures__/` because ESLint bans `fast-check` in non-test files under `src/engine/`, while engine tests may import `@/schemas/…`. App code never imports it, so it isn't bundled.

**Database tests** use `fake-indexeddb`, as today. The migration test creates a database with only `v1` applied, stores a row, closes it, and reopens it with `createFinxoDb`. Only `Date` is faked, because fake-indexeddb needs real timers.

**E2E**: `tests/e2e/smoke.spec.ts` must pass unchanged after T15.

## ADR impact

New file `docs/decisions/0020-unified-financial-profile-and-backup.md`. It supersedes nothing: ADR 0015's single stored profile stays.

```markdown
# 0020. One FinancialProfile document, versioned with Dexie, with capped JSON Backups

- Status: Proposed
- Date: 2026-12-24

## Context

The tax, debt and growth engines each define their own inputs, and the stored profile has two fields. Gross pay has two names, and a 401(k) contribution would exist both as a PreTaxDeduction and on an Account. Saved Changes count Periods from a start month that nothing stores. ADR 0002 asks for JSON backups, and ADR 0007 treats them as untrusted.

## Decision

- **One document.** Earners, OtherIncomes, Expenses, Debts, Accounts, Assets, Assumptions and Scenarios are stored together under `'current'` (ADR 0015). Items have UUIDs. One Zod schema checks every link between them.
- **Each fact once.** Gross pay is `grossMonthlyIncome` everywhere. 401(k) and payroll HSA contributions live on the Account, and PreTaxDeductions are derived. Nodes and Flows are derived, never stored.
- **Start month.** The profile stores the month its balances are from. Period 0 is that month.
- **One version number.** The Dexie version is also the Backup's `schemaVersion`. Each migration exports a pure upgrade function, used for stored rows and for older Backups. Migration files import no app code, so later schema changes can't alter them.
- **Backups** hold `app`, `schemaVersion`, `exportedAt` and `profile`. Reading only validates. Restoring is a separate save that replaces the profile.
- **Limits.** Files are at most 1 MB and every list has a cap. Imported simulation runs are lowered to 1,000, and the result reports it.

## Alternatives considered

- **One Dexie table per entity:** smaller writes, but links can't be checked in one place, and a restore spans many tables.
- **Storing PreTaxDeductions next to contributions:** closer to the engine inputs, but two copies can disagree.
- **Calendar dates in Changes:** no Start month needed, but ExtraPayment already uses Periods.
- **A separate Backup version:** independent of Dexie, but two numbers to keep in step.
- **Rejecting files with too many runs:** stricter, but a good backup would need hand editing.

## Consequences

- Every save rewrites the whole profile. It is at most a few hundred KB.
- A new Dexie version also raises the Backup version, even if the profile didn't change. Its upgrade function then returns the profile as is.
- Backups are not encrypted. The UI must say so.
- Revisit if profiles outgrow one document, or when sync or several profiles are planned.
```

## Approvals needed

- **`src/engine/__fixtures__/growth.ts`** (T2): rename `grossMonthlyPay` to `grossMonthlyIncome` in the inputs of G4, G5, G8 and G9. No expected value changes.
- **`src/db/migrations/v2.ts`** (T14): the new migration.
- No new dependency, tool config change, dataset change or edit to an existing ADR.

**Run `/build` in the default or accept-edits permission mode.** The guard hook asks for approval there. In auto mode it blocks protected writes outright, so T2 and T14 would stop.

## Risks and open follow-ups

- **Old tabs:** if Finxo is open in two tabs when version 2 first loads, Dexie closes the older tab's database connection. That tab needs a reload.
- **`crypto.randomUUID()` needs HTTPS or localhost.** Opening the dev server from a phone over plain `http://` would break saving on a new device.
- **Invalid stored data still crashes the onboarding screen**, as it does today. A recovery screen belongs in the Backup UI spec.
- **T15 is larger than the other tasks.** The database, repository and screen share one type, so they must change together.
- **Runs set inside the app can still go up to 10,000.** The cap applies only to imports. The Projection spec should run simulations in a worker and choose a limit for phones.
- **Follow-ups:** the Backup screens, a call to `requestPersistentStorage()`, applying Changes, the Horizon, deriving Nodes and Flows, and removing an Earner.
