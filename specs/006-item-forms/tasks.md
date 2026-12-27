# 006. Tasks

Each task is one red → green → refactor cycle, touches about 3 files or fewer (tests not counted) and ends with `pnpm check` green.
Order: glossary/ADR → schemas → engine → db → shared pieces → forms → screens → updating balances → e2e. There are no migration or worker tasks, and no task touches a protected path.

`sampleProfile` and `profileArbitrary` come from spec 004. `starterProfile` is defined in spec.md. M1–M5, E1–E4 and H1–H3 are the golden cases in plan.md "Tests".

- [x] **T1** [AC-29] Update the Glossary and draft ADR 0022
  - Test first: none (docs only).
  - Implement:
    - `docs/product.md` §3: add the sentence to Start month, exactly as in spec.md.
    - `docs/decisions/0022-editing-the-financial-profile.md`: the draft text from plan.md "ADR impact".
  - Done when: both files match spec.md and plan.md, no existing ADR is touched, and `pnpm check` is green.
  - Done: `docs/product.md`, `docs/decisions/0022-editing-the-financial-profile.md`

- [x] **T2** [EC-1] Export the list caps
  - Test first: `src/schemas/profile.test.ts`: `LIST_CAPS` is 2 Earners, 100 Expenses, 1 Scenario and 20 of every other list. A list at its cap parses, and one item more gives the same message as before.
  - Implement: `src/schemas/profile.ts`
  - Done when: tests pass, and the schema uses `LIST_CAPS` itself.
  - Done: `src/schemas/profile.ts`, `src/schemas/profile.test.ts`

- [x] **T3** [AC-20, AC-21, EC-20, EC-21, EC-22] Estimate a loan after some months
  - Test first: `src/engine/startMonth/monthsBetween.test.ts` and `moveDebt.test.ts`:
    - golden: M3, M4, M5 and the home loan of M1 and M2. Fixture: `src/engine/__fixtures__/profileEdits.ts`, written once with all M, E and H cases. Reference: the independent script described in plan.md.
    - `2026-12` → `2027-03` is 3, → `2026-12` is 0, → `2026-10` is −2;
    - a card is returned unchanged, and 700 months give the same loan balance as 600;
    - property: the balance never rises, the remaining term is max(1, n − N), and the result parses with `ProfileDebtSchema`;
    - property: `monthsBetween(a, b)` = −`monthsBetween(b, a)`.
  - Implement: `src/engine/startMonth/monthsBetween.ts`, `src/engine/startMonth/moveDebt.ts`, `src/engine/__fixtures__/profileEdits.ts`
  - Done when: tests pass, and no payment or interest rule is repeated outside `engine/loans`.
  - Done: `src/engine/startMonth/monthsBetween.ts`, `moveDebt.ts` and their tests, `src/engine/__fixtures__/profileEdits.ts` (new, values recomputed by the independent script)

- [x] **T4** [AC-21, AC-22, AC-24, EC-25, EC-26] Move the Start month
  - Test first: `src/engine/startMonth/moveChanges.test.ts` and `moveStartMonth.test.ts`:
    - golden: M1 and M2 as whole profiles, from the same fixture and reference;
    - a `lump-sum` at N − 1 is removed and one at N moves to 0. A `recurring` one that ends at N − 1 is removed, and one that ends at N stays until 0;
    - of two `expense-amount` Changes from 1 and 3, a move by 4 keeps the second. The same Change on another Expense stays;
    - the same or an earlier month returns an equal profile;
    - property: every rule of AC-24, with no argument changed;
    - property: moving Changes by a and then b equals moving them by a + b.
  - Implement: `src/engine/startMonth/moveChanges.ts`, `src/engine/startMonth/moveStartMonth.ts`
  - Done when: tests pass, and no file in the folder rounds.
  - Done: `src/engine/startMonth/moveChanges.ts`, `src/engine/startMonth/moveStartMonth.ts` and their tests

- [x] **T5** [AC-14, EC-17] Compute Equity
  - Test first: `src/engine/equity.test.ts`:
    - golden: E1–E4 from `src/engine/__fixtures__/profileEdits.ts`. Reference: the CFPB definition cited in plan.md.
    - property: Equity + the linked balance = market value, and without a link Equity = market value.
  - Implement: `src/engine/equity.ts`
  - Done when: tests pass.
  - Done: `src/engine/equity.ts`, `src/engine/equity.test.ts`

- [x] **T6** [AC-12, EC-19] Take a payment out of an Expense
  - Test first: `src/engine/cashflow/expenseWithoutPayment.test.ts`:
    - golden: H1–H3 from `src/engine/__fixtures__/profileEdits.ts`. Reference: the published payment of $1,199.10 for debt G1, and the independent script.
    - property: 0 ≤ result ≤ amount, and result + payment ≥ amount.
  - Implement: `src/engine/cashflow/expenseWithoutPayment.ts`
  - Done when: tests pass.
  - Done: `src/engine/cashflow/expenseWithoutPayment.ts` and its test

- [x] **T7** [AC-17, AC-18, EC-8] Remove Earners, OtherIncomes and Assets
  - Test first: `src/db/removeFromProfile.test.ts`:
    - `removeOtherIncome` and `removeAsset` drop one item. The linked Debt stays;
    - `removeEarner` with `'remove'` drops the Earner's 401(k) and payroll HSA with their Changes. With `'move'`, only their `earnerId` changes. The FilingStatus stays;
    - moving Accounts that exceed the other Earner's pay gives a profile the schema refuses;
    - an unknown id gives an equal profile;
    - property: with two Earners, `'remove'` always gives a valid profile without the id, and nothing is mutated.
  - Implement: `src/db/removeFromProfile.ts`
  - Done when: tests pass, and the existing removal tests are unchanged.
  - Done: `src/db/removeFromProfile.ts`, `src/db/removeFromProfile.test.ts`

- [x] **T8** [AC-6, AC-11, EC-11, EC-12, EC-13] Add and replace items
  - Test first: `src/db/putInProfile.test.ts`:
    - `addItem` appends, and adding the same id twice leaves one item;
    - `replaceItem` keeps the place in the list and every other item, and an unknown id gives an equal profile;
    - `addEarner` sets `married-filing-jointly`, and keeps every other Assumption;
    - property: replacing an item with itself gives an equal profile, for all six lists.
  - Implement: `src/db/putInProfile.ts`
  - Done when: tests pass without type assertions.
  - Done: `src/db/putInProfile.ts`, `src/db/putInProfile.test.ts`

- [x] **T9** [AC-1, AC-2, AC-7, AC-23] Name items and months
  - Test first:
    - `src/lib/itemNames.test.ts`: the names of all AccountTypes, Debt types, ExpenseCategories and FilingStatuses in spec.md.
    - `src/lib/startMonth.test.ts`: `formatMonth` gives "December 2026" and "January 2000", also in a time zone west of UTC.
  - Implement: `src/lib/itemNames.ts` (existing names moved from `src/features/sankey/nodeNames.ts`), `src/lib/startMonth.ts`
  - Done when: tests pass, and the Sankey's names are unchanged.
  - Done: `src/lib/itemNames.ts` (new), `src/lib/startMonth.ts` and their tests; `src/features/sankey/nodeNames.ts`, `SankeyScreen.tsx`, `TaxForm.tsx` (imports)

- [x] **T10** [AC-5, EC-9, EC-27] Share saving and its message
  - Test first: `src/lib/useSavedMessage.test.tsx`: the message appears after a save and goes away after 4 seconds. Focus moves to the heading only when it would otherwise be lost. The Sankey's tests stay unchanged and green, except for import paths.
  - Implement: move `saveEdit.ts` to `src/lib/`. Move the message out of `src/features/sankey/SankeyScreen.tsx` into `src/lib/useSavedMessage.ts` and `src/ui/saved-message.tsx`.
  - Done when: the Sankey behaves as before.
  - Done: `src/lib/saveEdit.ts` (moved from `src/features/sankey/`), `src/lib/useSavedMessage.ts` and its test, `src/ui/saved-message.tsx`, `src/features/sankey/SankeyScreen.tsx`, `AmountsForm.tsx`, `TaxForm.tsx`

- [x] **T11** [AC-4, AC-28, EC-2] Add text, select and percentage fields
  - Test first:
    - `src/lib/percentInput.test.ts`: the values of EC-2 with the APR range and message.
    - `src/ui/fields.test.tsx`: each field has its label, hint and error as accessible name and description.
  - Implement: `src/lib/percentInput.ts`, `src/ui/percent-field.tsx` (moved out of `TaxForm.tsx`), `src/ui/text-field.tsx`, `src/ui/select-field.tsx`
  - Done when: tests pass, and the tax form's tests are unchanged.
  - Done: `src/lib/percentInput.ts`, `src/ui/field.tsx` (shared label, hint and error), `percent-field.tsx`, `text-field.tsx`, `select-field.tsx` and their tests, `src/features/sankey/TaxForm.tsx`

- [x] **T12** [AC-4, AC-28] Add the choice field
  - Test first: `src/ui/choice-field.test.tsx`: a group with a legend, hints and an error. Nothing is selected without a value, arrow keys move the choice, and a tap anywhere on a row selects it.
  - Implement: `src/ui/choice-field.tsx`
  - Done when: tests pass, and each row is at least 44px tall.
  - Done: `src/ui/choice-field.tsx` and its test

- [x] **T13** [EC-14] Ask before dropping unsaved changes
  - Test first: `src/ui/sheet.test.tsx`: with `confirmClose`, Close, Escape and the backdrop show "Discard your changes?" and don't call `onClose`. "Discard" calls it, "Keep editing" goes back to the same content. If the browser closes the dialog itself, it opens again with the question. Without `confirmClose`, the existing tests stay unchanged.
  - Implement: `src/ui/sheet.tsx`
  - Done when: tests pass.
  - Done: `src/ui/sheet.tsx`, `src/ui/sheet.test.tsx`, `src/ui/button.tsx` (secondary variant)

- [x] **T14** [AC-4, AC-6, AC-7, EC-10] Turn Earners, OtherIncomes, Expenses and Assets into form values and back
  - Test first: `src/features/items/simpleForms.test.ts`:
    - property: every generated item survives item → form → item;
    - an empty Expense name becomes its category. An empty Earner, OtherIncome or Asset name gives "Enter a name.";
    - the names of EC-10.
  - Implement: `src/features/items/simpleForms.ts`
  - Done when: tests pass, and every schema ends in the domain schema.
  - Done: `src/features/items/simpleForms.ts` and its test, `src/features/items/inputs.ts` (shared choice and name inputs)

- [x] **T15** [AC-4, AC-6, AC-7, EC-2, EC-3, EC-4, EC-5, EC-15] Turn Debts into form values and back
  - Test first: `src/features/items/debtForm.test.ts`:
    - property: every generated Debt survives Debt → form → Debt;
    - the values and messages of EC-2, EC-3 and EC-5;
    - a payment below the interest gives the schema's message on the payment field;
    - a card changed into an auto loan keeps name, balance and APR, and has no payment plan.
  - Implement: `src/features/items/debtForm.ts`
  - Done when: tests pass.
  - Done: `src/features/items/debtFormSchema.ts` (renamed in T19: `debtForm.ts` clashes with `DebtForm.tsx` where file names ignore case) and its test, `src/features/items/inputs.ts`

- [x] **T16** [AC-4, AC-6, AC-7, AC-9, AC-10, EC-6, EC-7, EC-15] Turn Accounts into form values and back
  - Test first: `src/features/items/accountForm.test.ts`:
    - property: every generated Account survives Account → form → Account;
    - each allocation choice gives its bps, a stored 8,000/2,000/0 shows as "Mostly stocks", and 7,000/2,000/1,000 as percentages. 90% gives the message of EC-6;
    - the limits of EC-7, and "No match" stores no rule;
    - a `401k` changed into an `ira` has no EmployerMatch and no `earnerId`;
    - with one Earner the `earnerId` is filled in. With two, a missing choice gives an error.
  - Implement: `src/features/items/accountForm.ts`
  - Done when: tests pass.
  - Done: `src/features/items/accountFormSchema.ts` (renamed in T19: `accountForm.ts` clashes with `AccountForm.tsx` where file names ignore case) and its test, `src/features/items/inputs.ts`

- [x] **T17** [AC-4, AC-5, AC-27, EC-8, EC-9, EC-11, EC-12, EC-13, EC-14] Open, save and close an item form
  - Test first: `src/features/items/ItemSheets.test.tsx`, with the Expense form and a profile in the database:
    - adding stores a new item with a UUID and shows no error. Two quick taps on Save store one;
    - editing stores only that item, and an edit made elsewhere to another item survives;
    - a refused Save keeps the typed values and stores nothing, and a too-large amount shows its message;
    - the sheet closes when the item is removed from the database;
    - closing after a change asks first, and without a change it doesn't;
    - the store holds only the open sheet.
  - Implement: `src/features/items/itemsStore.ts`, `ItemSheets.tsx`, `ItemFormFrame.tsx`, `ExpenseForm.tsx`
  - Done when: tests pass, and every write goes through `saveEdit()`.
  - Done: `src/features/items/itemsStore.ts`, `ItemSheets.tsx` and its test, `ItemFormFrame.tsx`, `useSaveItem.ts` (every write goes through `saveEdit()`), `ExpenseForm.tsx`, `__fixtures__/openSheets.ts`

- [x] **T18** [AC-4, AC-11, EC-8, EC-16] Add the Earner and OtherIncome forms
  - Test first: `src/features/items/EarnerForm.test.tsx` and `OtherIncomeForm.test.tsx`:
    - `starterProfile` plus "Sam" at 300,000 stores two Earners and `married-filing-jointly`, and the FlowGraph has the amounts of AC-11;
    - the line about the FilingStatus names the current one, and is missing when it is already joint;
    - the line of EC-16 appears only with a TaxOverride;
    - pay below the PreTaxDeductions is refused with the schema's message.
  - Implement: `src/features/items/EarnerForm.tsx`, `OtherIncomeForm.tsx`, `ItemSheets.tsx`
  - Done when: tests pass.
  - Done: `src/features/items/EarnerForm.tsx`, `OtherIncomeForm.tsx` and their tests, `TaxOverridesNote.tsx`, `ItemSheets.tsx`

- [x] **T19** [AC-4, AC-12, AC-13, AC-23, EC-4, EC-5, EC-19] Add the Debt form
  - Test first: `src/features/items/DebtForm.test.tsx`:
    - each type shows only its own fields, and the balance label names the Start month;
    - AC-12 with "Yes" and with "No": the stored Expense and the FlowGraph's Unallocated. Without an answer, "Choose one.";
    - the question is missing when editing, for other types, and when housing is 0. With two housing Expenses, the user picks one;
    - a payment above Housing sets it to 0.
  - Implement: `src/features/items/DebtForm.tsx`, `ItemSheets.tsx`
  - Done when: tests pass, and the Debt and the Expense are stored in one update.
  - Done: `src/features/items/DebtForm.tsx` and its test, `debtFormSchema.ts` (`addDebt`), `ItemSheets.tsx`

- [x] **T20** [AC-4, AC-8, AC-9, AC-10, EC-6, EC-7, EC-8] Add the Account form
  - Test first: `src/features/items/AccountForm.test.tsx`:
    - the `401k` of AC-8 is stored, and the FlowGraph has its amounts;
    - a new Account has no allocation selected, except `savings`. The total is shown while typing;
    - tiers can be added up to 3 and removed down to 1;
    - "Whose paycheck?" appears only with two Earners. A payroll `hsa` lowers the taxes, and one paid from the user's own money doesn't;
    - a contribution above gross pay is refused with the schema's message.
  - Implement: `src/features/items/AccountForm.tsx`, `AllocationFields.tsx`, `EmployerMatchFields.tsx`
  - Done when: tests pass, and no copy recommends an allocation.
  - Done: `src/features/items/AccountForm.tsx` and its test, `AllocationFields.tsx`, `EmployerMatchFields.tsx`, `ItemSheets.tsx`

- [x] **T21** [AC-4, AC-14, AC-23, EC-17, EC-18] Add the Asset form
  - Test first: `src/features/items/AssetForm.test.tsx`:
    - linking the home loan shows "Equity $125,000.00", and a car worth less than its loan shows "-$7,000.00";
    - a Debt linked to another Asset isn't offered. Without Debts, the field is missing;
    - "None" stores the Asset without a link.
  - Implement: `src/features/items/AssetForm.tsx`, `ItemSheets.tsx`
  - Done when: tests pass.
  - Done: `src/features/items/AssetForm.tsx` and its test, `ItemSheets.tsx`

- [x] **T22** [AC-15, AC-16, AC-17, EC-8, EC-16] Remove an item
  - Test first:
    - `src/features/items/removalEffects.test.ts`: the lines of AC-16 for `sampleProfile`, one and several Changes, and no line when nothing else changes.
    - `src/features/items/RemoveItem.test.tsx`: "Keep" changes nothing, and "Remove" stores the profile without the item, for all six kinds. The last Earner has no Remove button. An Earner with Accounts needs a choice, both choices work, and a refused move shows the reason.
  - Implement: `src/features/items/removalEffects.ts`, `RemoveItem.tsx`, `ItemFormFrame.tsx`
  - Done when: tests pass, and every removal goes through `removeFromProfile.ts`.
  - Done: `src/features/items/removalEffects.ts` and `RemoveItem.tsx` with their tests, `ItemFormFrame.tsx`, and the Remove button in the six forms

- [x] **T23** [AC-1, AC-2, AC-14, EC-1, EC-27, EC-28] Build the "Your numbers" screen
  - Test first:
    - `src/features/items/itemRows.test.ts`: the text of each row of `sampleProfile`, as in the table of AC-2.
    - `src/features/items/NumbersScreen.test.tsx`: sections and rows in order, the empty lines, and the Start month. A list at its cap has no Add button. The focus rules of EC-27. Loading and invalid data.
  - Implement: `src/features/items/itemRows.ts`, `ItemSection.tsx`, `NumbersScreen.tsx`
  - Done when: tests pass.
  - Done: `src/features/items/itemRows.ts` and `NumbersScreen.tsx` with their tests, `ItemSection.tsx`

- [x] **T24** [AC-3, EC-28] Add the route and the links
  - Test first: `src/app/App.test.tsx`: `/numbers` with a profile shows the screen, and without one goes to `/start`. The links go both ways.
  - Implement: `src/app/App.tsx`, `src/features/sankey/SankeyScreen.tsx`
  - Done when: tests pass.
  - Done: `src/app/App.tsx` and its test, `src/features/sankey/SankeyScreen.tsx`

- [x] **T25** [AC-25, AC-26, EC-1] Open the forms from the Sankey
  - Test first: `src/features/sankey/NodeSheet.test.tsx` and `SankeyScreen.test.tsx`:
    - every row of the table in AC-25 for `sampleProfile`;
    - "Edit details" closes the Node sheet, opens the form and saves. The diagram then shows the new amount;
    - "Add expense" in Groceries starts with that category;
    - every existing assertion of both files stays.
  - Implement: `src/features/sankey/NodeSheet.tsx`, `src/features/sankey/nodeItems.ts`, `src/features/sankey/SankeyScreen.tsx`
  - Done when: tests pass.
  - Done: `src/features/sankey/nodeItems.ts`, `NodeSheet.tsx` and `SankeyScreen.tsx` with their tests, `src/features/items/itemLists.ts`, `ItemSection.tsx`

- [x] **T26** [AC-20, AC-21, EC-20, EC-24, EC-25, EC-29] Update all balances
  - Test first:
    - `src/features/items/balancesForm.test.ts`: the fields and first values for `sampleProfile` in March 2027. A balance above 0 for an ended term, and one whose payment doesn't cover the interest, give an error on that field.
    - `src/features/items/BalancesForm.test.tsx`: saving stores `2027-03`, 357 months and every balance as shown. If the profile was moved in the meantime, terms move only once. A profile without balances can be saved.
  - Implement: `src/features/items/balancesForm.ts`, `BalancesForm.tsx`, `ItemSheets.tsx`
  - Done when: tests pass, and estimates are labeled as estimates.
  - Done: `src/features/items/balancesFormSchema.ts` (named so that it can stand next to `BalancesForm.tsx`) and `BalancesForm.tsx` with their tests, `ItemSheets.tsx`

- [x] **T27** [AC-19, AC-23, EC-23] Say when balances are old
  - Test first: `src/features/items/StaleBalances.test.tsx`, with a fixed date:
    - the line and button appear in a later month, on both screens. They are missing in the same or an earlier month, and in 2100;
    - the button opens the update form;
    - the Debt, Account and Asset forms show their note in a later month, and saving one of them keeps the Start month.
  - Implement: `src/features/items/StaleBalances.tsx`, `NumbersScreen.tsx`, `ItemFormFrame.tsx`, `src/features/sankey/SankeyScreen.tsx`
  - Done when: tests pass.
  - Done: `src/features/items/StaleBalances.tsx` and its test, `ItemFormFrame.tsx`, `NumbersScreen.tsx`, the Debt, Account and Asset forms, `src/features/sankey/SankeyScreen.tsx`, `src/lib/useCurrentMonth.ts` and its test, `src/ui/leaveSheet.ts`, `src/ui/sheet.tsx`

- [x] **T28** [AC-3, AC-8, AC-12, AC-14, AC-17, AC-19, AC-20, AC-21, AC-27, AC-28, EC-14, EC-27] Cover the journeys end to end
  - Test first: `tests/e2e/items.spec.ts`: the four journeys in plan.md "E2E", on all three Playwright projects. No request leaves the app's own origin.
  - Implement: only fixes that the tests reveal.
  - Done when: `pnpm check`, `pnpm build` and `pnpm test:e2e` are green, `git diff` shows no change to `package.json`, the lockfile or `src/db/migrations/`, and no copy uses "will" or "guaranteed".
  - Done: `tests/e2e/items.spec.ts`, and a small gap in `src/features/items/EmployerMatchFields.tsx`
