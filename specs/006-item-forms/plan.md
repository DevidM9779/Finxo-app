# 006. Plan

## Approach

Engine first, then storage helpers, then the forms from the inside out, so `pnpm check` stays green throughout:

1. The engine: moving the Start month, Equity, and lowering a housing Expense, with golden cases.
2. Pure functions that add, replace and remove items.
3. Shared pieces that move out of `features/sankey/`, new field components, and a sheet that can ask before closing.
4. The form schemas (strings ↔ items), then the forms, then removal.
5. The "Your numbers" screen and the shortcuts on the Sankey.
6. "Update your balances", then the e2e journeys.

**One form, two directions.** Each form schema has a pair of pure functions: item → form values, and form values → item. A property test sends every generated item through both and expects it back unchanged (AC-6). It covers most field bugs without rendering anything.

**One way to save.** Every form calls `saveEdit()` from spec 005. It applies the edit to the profile as stored at that moment, validates it, and checks that the Sankey can still be built.

## Schemas (src/schemas)

No domain schema changes shape. `profile.ts` exports its list caps, so the UI doesn't repeat them:

```ts
/** The most items each list can hold. Imported backups are untrusted, so every list has a cap. */
export const LIST_CAPS = {
  earners: 2,
  otherIncomes: 20,
  expenses: 100,
  debts: 20,
  accounts: 20,
  assets: 20,
  scenarios: 1,
} as const;
```

The error messages stay the same. Form schemas live with their forms in `src/features/items/`, like `onboardingFormSchema.ts`, and end in the domain schema with `.pipe()` or `safeParse`. Item types are always the existing `z.infer` types.

## Engine (src/engine)

```ts
// startMonth/monthsBetween.ts
/** Whole months from one YYYY-MM to another. Negative when `to` is earlier. */
monthsBetween(from: string, to: string): number;

// startMonth/moveDebt.ts
/** A Debt `periods` months later: loans are estimated, cards stay as they are. */
moveDebt(debt: ProfileDebt, periods: number): ProfileDebt;

// startMonth/moveChanges.ts
/** A Scenario's Changes, counted from a Start month that is `periods` later. */
moveChanges(changes: readonly Change[], periods: number): Change[];

// startMonth/moveStartMonth.ts
/** The profile with a later Start month. The same profile when `to` isn't later. */
moveStartMonth(profile: FinancialProfile, to: string): FinancialProfile;

// equity.ts
/** An Asset's market value minus the balance of its linked Debt (Cents, may be negative). */
equity(asset: Asset, debts: readonly ProfileDebt[]): Cents;

// cashflow/expenseWithoutPayment.ts
/** What is left of an Expense once a payment is taken out of it: max(0, amount − payment). */
expenseWithoutPayment(amount: Cents, payment: Cents): Cents;
```

**`monthsBetween`** works on the digits: 12 × (year₂ − year₁) + (month₂ − month₁). The engine can't use `Date` (ADR 0014).

**`moveDebt`**, for N = `periods` > 0:

- `revolving`: unchanged. Spending on the card can't be known.
- `amortized`: the new balance is the `endBalance` of the last row of `simulateDebt(toDebtInput(debt, min(N, 600)))`. Without rows (balance 0), it stays 0. A Period's payment is made at its end (ADR 0018), so after N Periods this is the balance at the start of Period N, the new Period 0.
- `term`: `remainingTermMonths` = max(1, n − N). The schema needs at least 1, also for a loan that is paid off.
- `payment`: the payment stays. It still covers the interest, because the balance never rises.

**`moveChanges`**, for each Change:

| Change                                         | New Periods                                           | Removed when |
| ---------------------------------------------- | ----------------------------------------------------- | ------------ |
| `expense-amount`, `contribution-amount` from p | from max(0, p − N)                                    | see below    |
| `extra-payment`, `recurring` from p until u    | from max(0, p − N) until u − N (or still without end) | u − N < 0    |
| `extra-payment`, `lump-sum` at p               | at p − N                                              | p − N < 0    |

Of the Changes that set the same Expense or contribution and have p ≤ N, only the one with the largest p stays. The others were already replaced by it, and the schema refuses two from the same Period.

- **Rounding:** none of these functions calls `roundCents()`. Interest and payments are rounded inside `simulateDebt`, once per money amount per Period (ADR 0018). Everything else is added or subtracted with `subtractCents`.
- **Units:** the estimates are Nominal amounts of the new Start month. No market returns are involved, so there is no Band.
- A Scenario's ExtraPayments don't lower the estimate, because they are a "what if", not payments that were made.

## Persistence (src/db)

No migration, no new version, and the stored shape is the same. Two files of pure functions, called through `profileRepository.update()`:

`removeFromProfile.ts` (extended):

```ts
removeOtherIncome(profile, id): FinancialProfile;
removeAsset(profile, id): FinancialProfile;
/** `accounts` decides what happens to the Accounts that the Earner's paycheck funds. */
removeEarner(profile, id, accounts: 'remove' | 'move'): FinancialProfile;
```

`'remove'` calls `removeAccount` for each linked Account, so their Changes go too. `'move'` sets their `earnerId` to the other Earner. Removing the only Earner gives an invalid profile, which `update()` refuses. The UI never offers it.

`putInProfile.ts` (new):

```ts
type ItemList = 'earners' | 'otherIncomes' | 'expenses' | 'debts' | 'accounts' | 'assets';
/** Adds an item at the end. If its id is already there, replaces that item (EC-11). */
addItem<L extends ItemList>(profile, list: L, item: FinancialProfile[L][number]): FinancialProfile;
/** Replaces the item with the same id, in place. If it is gone, nothing changes (EC-12). */
replaceItem<L extends ItemList>(profile, list: L, item: FinancialProfile[L][number]): FinancialProfile;
/** Adds an Earner. With two Earners, the FilingStatus becomes `married-filing-jointly`. */
addEarner(profile, earner: ProfileEarner): FinancialProfile;
```

A new item gets its UUID when its form opens, not when it is saved.

## Workers

None. The heaviest step is up to 20 loans over 600 Periods, once, when the update form opens and once when it is saved.

## UI (src/features, src/ui)

**Routes** (`src/app/App.tsx`): `/numbers` → `NumbersScreen`, up to 448px wide. `/` and `/start` don't change.

**State** (ADR 0008): `src/features/items/itemsStore.ts` (Zustand) holds which sheet is open, never profile data:

```ts
type OpenSheet =
  | { kind: 'add'; list: ItemList; category?: ExpenseCategory }
  | { kind: 'edit'; list: ItemList; id: string }
  | { kind: 'balances' };
```

Drafts live in React Hook Form. `ItemSheets` renders the open sheet. The Sankey and "Your numbers" both include it.

**From a Node sheet to a form:** the button clears the Sankey's selection and opens the item's sheet in one step. The first dialog closes and gives focus back to its Node before the second one opens, so closing the second one returns there too.

**Screens at 375px** (343px of content):

```
Finxo
Your numbers                 See your month
Balances from December 2026
Your balances are from December 2026.  [Update balances]   <- only in a later month

Income
 You                          $8,000.00
 Gross pay                      a month
 Rental income                  $400.00
 After tax                      a month
 [+ Add earner]  [+ Add other income]

Debts
 Home loan                  $200,000.00
 Mortgage · 6% APR
 Credit card                  $5,000.00
 Credit card · 24% APR
 [+ Add debt]
...

---- sheet ------------------------------
Add debt                              [x]
Type          [ Mortgage            v ]
Name          [ Mortgage              ]   <- placeholder: the name used when empty
Balance in December 2026
              $ [ 200,000.00          ]
APR           [ 6                    %]
Payment       (o) Months left  [ 360  ]
              ( ) Monthly payment
Is this payment already in one of your housing expenses?
              (o) Yes, in Housing ($1,500.50)
              ( ) No, it's separate
Housing changes from $1,500.50 to $301.40.
[ Save                                ]
```

**Components in `src/features/items/`**

| File                                                                                                           | Content                                                                   |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `NumbersScreen.tsx`, `ItemSection.tsx`, `itemRows.ts`                                                          | The screen, one section, and the text of each row                         |
| `ItemSheets.tsx`                                                                                               | Renders the open sheet, and closes it when its item is gone (EC-12)       |
| `ItemFormFrame.tsx`                                                                                            | What the forms share: error line, Save, Remove, and the question of EC-14 |
| `EarnerForm.tsx`, `OtherIncomeForm.tsx`, `ExpenseForm.tsx`, `AssetForm.tsx`, `DebtForm.tsx`, `AccountForm.tsx` | One form each                                                             |
| `simpleForms.ts`, `debtForm.ts`, `accountForm.ts`                                                              | Form schemas and the item → form functions                                |
| `AllocationFields.tsx`, `EmployerMatchFields.tsx`                                                              | The two larger parts of the Account form                                  |
| `RemoveItem.tsx`, `removalEffects.ts`                                                                          | The confirmation, and what it names                                       |
| `BalancesForm.tsx`, `balancesForm.ts`                                                                          | "Update your balances"                                                    |
| `StaleBalances.tsx`                                                                                            | The line of AC-19                                                         |

**Saving the update form:** `update()` gets the stored profile, applies `moveStartMonth(profile, to)`, then writes each shown balance by id. `to` is the month in which the sheet was opened. If another tab already moved the Start month, `moveStartMonth` returns the profile unchanged (EC-25). An item added elsewhere in the meantime keeps its moved balance. A removed one is ignored.

**Errors next to fields:** `debtForm.ts` runs `ProfileDebtSchema`, whose error for a payment below the interest has the path `paymentTerms.monthlyPayment`. The form maps it to its payment field. `balancesForm.ts` runs the same schema per loan, so the message appears next to the right one (EC-29). Rules that span items, such as PreTaxDeductions, come back from `saveEdit()` and appear above Save.

**Shared pieces**

- Moved without a change in behavior: `saveEdit.ts` to `src/lib/`; the names of ExpenseCategories and FilingStatuses from `nodeNames.ts` to `src/lib/itemNames.ts`; the "Saved on this device." message and its focus rule (spec 005, EC-15) from `SankeyScreen.tsx` to `src/lib/useSavedMessage.ts` and `src/ui/saved-message.tsx`; the percentage field from `TaxForm.tsx` to `src/ui/percent-field.tsx`.
- New: `src/ui/text-field.tsx`, `src/ui/select-field.tsx`, and `src/ui/choice-field.tsx` (native radio buttons in a `<fieldset>`, 44px rows). `src/lib/percentInput.ts` parses a percentage with a range, like `dollarInput`.
- `src/lib/startMonth.ts` gets `formatMonth('2026-12')` → "December 2026" with `Intl`, in UTC so that the time zone can't shift the month.
- `src/ui/sheet.tsx` gets an optional `confirmClose`. When it is true, Close, Escape and the backdrop show "Discard your changes?" in the sheet. Browsers may close a dialog on a second Escape without asking. The sheet then opens again with the question.

## Files to touch

| Path                                                                                                      | New/Modify | Why                              | Protected?                    |
| --------------------------------------------------------------------------------------------------------- | ---------- | -------------------------------- | ----------------------------- |
| `docs/product.md`                                                                                         | Modify     | Start month                      | No                            |
| `docs/decisions/0022-editing-the-financial-profile.md`                                                    | New        | Draft ADR                        | New Proposed ADRs are allowed |
| `src/schemas/profile.ts`                                                                                  | Modify     | Export the list caps             | No                            |
| `src/engine/startMonth/*`, `src/engine/equity.ts`, `src/engine/cashflow/expenseWithoutPayment.ts`         | New        | The engine                       | No                            |
| `src/engine/__fixtures__/profileEdits.ts`                                                                 | New        | Golden cases M1–M5, E1–E4, H1–H3 | New fixtures are allowed      |
| `src/db/removeFromProfile.ts`                                                                             | Modify     | Earners, OtherIncomes, Assets    | No                            |
| `src/db/putInProfile.ts`                                                                                  | New        | Add and replace items            | No                            |
| `src/lib/itemNames.ts`, `percentInput.ts`, `saveEdit.ts`, `useSavedMessage.ts`                            | New        | Shared helpers, mostly moved     | No                            |
| `src/lib/startMonth.ts`                                                                                   | Modify     | Month names                      | No                            |
| `src/ui/percent-field.tsx`, `text-field.tsx`, `select-field.tsx`, `choice-field.tsx`, `saved-message.tsx` | New        | Shared components                | No                            |
| `src/ui/sheet.tsx`                                                                                        | Modify     | Ask before closing               | No                            |
| `src/features/items/*`                                                                                    | New        | Screen, forms, removal, update   | No                            |
| `src/features/sankey/NodeSheet.tsx`, `SankeyScreen.tsx`, `AmountsForm.tsx`, `TaxForm.tsx`, `nodeNames.ts` | Modify     | Shortcuts and moved pieces       | No                            |
| `src/app/App.tsx`                                                                                         | Modify     | Route                            | No                            |
| `tests/e2e/items.spec.ts`                                                                                 | New        | The new journeys                 | No                            |

## Tests

**Golden cases** in `src/engine/__fixtures__/profileEdits.ts`, written once, because the guard hook protects the file as soon as it exists. Reference for M and H: a separate Python script with exact fractions and no project code, using the annuity formula and rounding rules cited in `debts.ts`. Its first rows match the approved golden case G1. Reference for E: the CFPB's definition, "the amount your property is currently worth, minus the amount of any existing mortgage on your property" (<https://www.consumerfinance.gov/consumer-tools/mortgages/answers/key-terms/>).

| Case | Input                                                     | Expected                                                                                                                         |
| ---- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| M1   | `sampleProfile`, `2026-12` → `2027-03` (N = 3)            | Home loan 19,939,970 with 357 months. Changes: ExtraPayment from 0, Expense from 1 → 0, contribution from 12 → 9. Rest unchanged |
| M2   | `sampleProfile`, `2026-12` → `2027-12` (N = 12)           | Home loan 19,754,399 with 348 months. Changes: all three from 0                                                                  |
| M3   | Loan 2,500,000 · 700 · `payment` 60,000, N = 3 and N = 60 | 2,362,953 (ends of Periods 0–2: 2,454,583, 2,408,901, 2,362,953), and 0                                                          |
| M4   | Loan 1,000,000 · 0 · `term` 7, N = 3                      | 571,429 with 4 months                                                                                                            |
| M5   | Loan 1,000,000 · 600 · `term` 3, N = 3 and N = 5          | 0 with 1 month                                                                                                                   |
| E1   | Home 32,500,000, linked Debt 20,000,000                   | 12,500,000                                                                                                                       |
| E2   | Car 1,800,000, linked Debt 2,500,000                      | −700,000                                                                                                                         |
| E3   | Car 1,800,000, no linked Debt                             | 1,800,000                                                                                                                        |
| E4   | Car 1,800,000, linked Debt 0                              | 1,800,000                                                                                                                        |
| H1   | Housing 150,050, payment 119,910 (debt G1)                | 30,140                                                                                                                           |
| H2   | Housing 119,910, payment 119,910                          | 0                                                                                                                                |
| H3   | Housing 100,000, payment 119,910                          | 0                                                                                                                                |

After M1 and M2, the payment derived from the new balance and term is still 119,910.

The Sankey amounts in AC-8 and AC-11 come from the same script and the 2026 rules cited in `tax2026.ts` (IRS Rev. Proc. 2025-32, SSA wage base).

**Property tests** (fast-check, with `profileArbitrary` from spec 004):

- `moveStartMonth`: the rules of AC-24. Moving Changes by a and then by b equals moving them by a + b;
- `monthsBetween(a, b)` = −`monthsBetween(b, a)`, and adding months to a gets to b;
- `equity` + the linked balance = market value;
- `expenseWithoutPayment`: 0 ≤ result ≤ amount, and result + payment ≥ amount;
- every item survives item → form → item (AC-6);
- `addItem`, `replaceItem` and the removals change only what they name, and mutate nothing.

**Component tests** use `fake-indexeddb` and check the stored profile after Save. Tests set the date with `vi.setSystemTime`, faking only `Date`, so that Dexie's timers keep running.

**Existing tests** keep their assertions. Only import paths change where a helper moved.

**E2E** (`tests/e2e/items.spec.ts`, all three Playwright projects). `page.clock.setFixedTime` sets the month without stopping timers:

1. December 2026: quick start with `starterProfile` → add the mortgage of AC-12 with "Yes" → Housing $301.40 and Unallocated $2,698.67 → add a home linked to it → its Equity.
2. March 2027: "Update balances" → the mortgage starts at $199,399.70 → save → "Balances from March 2027", 357 months left.
3. Add a second Earner and a 401(k), remove the Earner, and choose what happens to the Account.
4. 44px touch areas and no sideways scrolling at 375px and 320px, on `/numbers` and in the Account form. Escape with unsaved changes asks first. Focus rules of EC-27.

## ADR impact

New file `docs/decisions/0022-editing-the-financial-profile.md`. It supersedes nothing. It refines ADR 0020, which stored the Start month but didn't say how it moves, and covered removal only for Debts, Expenses and Accounts.

```markdown
# 0022. Editing the FinancialProfile: moving the Start month and removing Earners

- Status: Proposed
- Date: 2026-12-24

## Context

ADR 0020 stores one Start month for every balance, and Changes count Periods from it. It doesn't say how the Start month moves when time passes. A balance updated on its own would mix months, and shifting Period 0 would silently move saved Changes. ADR 0020 also promises that removing an item is never refused, but a 401(k) needs an Earner.

## Decision

- **All balances move together.** One form updates every Debt, Account and Asset, and sets the Start month to the current month. Editing a single item never moves it. It never moves backward.
- **`moveStartMonth(profile, to)`** is a pure engine function. The form then writes the balances the user confirmed.
- **Loans are estimated:** the balance after N regular payments, from the DebtSchedule. The remaining term drops by N, to at least 1. A Scenario's ExtraPayments don't count, because they weren't made. Cards, Accounts and Assets keep their last amount.
- **Changes keep their calendar date.** Their Periods drop by N. One that still applies starts at Period 0, and finished ones are removed. If two that started set the same amount, the later one stays.
- **Monthly amounts stay as entered.** They aren't raised by inflation.
- **Removing an Earner needs a choice** when Accounts depend on their paycheck: remove the Accounts too, which always works, or move them to the other Earner, which is refused if the PreTaxDeductions would be more than that Earner's gross pay. The last Earner can't be removed.
- **Adding a second Earner** sets the FilingStatus to `married-filing-jointly` in the same save, because no other status allows two.

## Alternatives considered

- **Moving the Start month on any balance edit:** fewer steps, but untouched balances would count as current.
- **A date per balance:** precise, but every engine would need to bring balances to one month first.
- **Keeping the old loan balance with fewer months left:** the derived payment would rise for no reason.
- **Dropping every Change that has started:** simpler, but loses changes the user still wants to explore.

## Consequences

- Every balance in a profile belongs to one month, so projections start from a consistent picture.
- A `term` loan that was paid down faster gets a lower derived payment after an update. Storing the payment instead avoids it.
- Between updates, users see balances from an older month, and the UI must say which.
- Revisit when Scenarios can be edited, or if users want to update balances one at a time.
```

## Approvals needed

- **ADR 0022**: the draft starts as `Proposed`. Its status changes only when you accept it.
- **CLAUDE.md** (optional, protected, not in tasks.md): the architecture map lists the feature folders and doesn't know `items/` yet. Suggested: `UI by feature: onboarding/, items/, sankey/, …`.
- No other protected path, dependency, tool config or migration is touched. No existing golden value changes.

## Risks and open follow-ups

- **Extra payments and `term` loans:** after an update with a lower balance, the derived payment drops, although real loans rarely recast (ADR 0018). The user can switch the loan to "Monthly payment".
- **Lowering Housing** changes the Expense once. A Scenario's `expense-amount` Change on that Expense keeps its own amount. No screen creates Changes yet.
- **HSA paid from the user's own money** is deductible on a tax return, but the tax estimate leaves that out. The hint says so.
- **Long forms on small phones:** the Account form is the longest. The e2e test checks it at 320px. If the sheet feels cramped with a keyboard open, a full page is the fallback.
- **The golden values weren't compared with the engine while planning.** They come only from the independent script, so the tests in T3 to T6 are their first comparison. If one fails, stop and check both sides.
- **Data at risk:** users can now enter much more, but Backup screens come with spec 010. Asking for persistent storage (`requestPersistentStorage()`, spec 004) could be brought forward.
- **Follow-ups:** birth year and Assumptions form, Net worth, GlossaryTerms, Backup screens (010).
