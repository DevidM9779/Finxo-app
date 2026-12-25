# 006. Item forms and updating balances

- Status: Accepted
- Date: 2026-12-24
- Product area: Onboarding ("refine later") and Today's Sankey · MVP (also the forms behind Debts, Accounts and investments, and Assets, equity and net worth)
- OnboardingPath: both

## What

Users can enter and maintain their whole FinancialProfile, not only pay and housing.

- **"Your numbers"**, a new screen that lists every Earner, OtherIncome, Expense, Debt, Account and Asset, with an Add button per section.
- **One form per item**, in a bottom sheet, to add, edit, rename and remove it. The Sankey's sheets open the same forms.
- **"Update your balances"**, one form with every balance and market value. Saving it moves the Start month to the current month.
- **Equity** for every Asset that is linked to a Debt.

## Why

- Journey 2, _See today_, promises "exact APR, line items, balances". Today users can only change amounts that already exist, so most of them see taxes, housing and a large Unallocated.
- Principle 6, _Value before effort_: quick start needs two numbers. This is where users refine them.
- Principle 7, _One picture, many lenses_: Projections and Insights need real Debts, Accounts and Assets to work with.
- Balances get old. Without a way to move the Start month, a profile from December would still count as "today" in March.

## Glossary

- Uses: FinancialProfile, Earner, OtherIncome, Expense, ExpenseCategory, Debt, LoanType, MinimumPayment, Account, AccountType, EmployerMatch, PreTaxDeduction, Asset, Equity, FilingStatus, TaxOverride, Assumptions, Start month, Period, Scenario, Change, ExtraPayment, DebtSchedule, Node, Flow, FlowGraph, Unallocated, Shortfall, Take-home pay, Tip, Cents, Basis points.
- New terms: none.
- Changed terms (Task 1):
  - **Start month**: add this sentence: "It moves forward only when the user updates every balance at once."

## Scope

### In scope

- Route `/numbers` with the "Your numbers" screen, and links between it and the Sankey.
- Forms for the six kinds of item, with every field the FinancialProfile stores for them.
- Removing any item, with a confirmation that names what else changes. New functions in `src/db/removeFromProfile.ts` for Earners, OtherIncomes and Assets.
- A second Earner, including the change to `married-filing-jointly`.
- A question that keeps a new mortgage from being counted twice in housing.
- "Update your balances" and moving the Start month, with estimated loan balances.
- "Edit" and "Add" buttons in the Sankey's sheets. The amount fields of spec 005 stay.
- Docs: the Glossary change and draft ADR 0022 (Proposed).

### Out of scope

- Backup and Restore screens (spec 010), and asking for persistent storage.
- Net worth. It comes with the Projections.
- Birth year, target age, inflation and the other growth Assumptions. FilingStatus and state tax keep their form from spec 005.
- Creating or editing Scenarios and Changes. Existing ones only stay consistent.
- Yearly, weekly or biweekly amounts, checking IRS contribution limits, and Asset values that change over time (open question in product.md §7).
- Reordering items, undo, and changing several items at once, except balances.
- Changes to the quick-start form.
- Tap-to-define GlossaryTerms. The forms use short hints instead.

## Acceptance criteria

Amounts are Cents, rates are bps. `sampleProfile` is the test profile from spec 004. **`starterProfile`** is the profile of spec 005, AC-14: one Earner "You" at 500,000, one Expense "Housing" at 150,050, `single`, 0% state tax, Start month `2026-12`. M1–M5, E1–E4 and H1–H3 are the golden cases in plan.md, computed by an independent script.

**Your numbers**

- **AC-1**: `/numbers` lists every item of the profile, in stored order, under Income (Earners, then OtherIncomes), Expenses, Debts, Accounts and Assets. An empty section says so, for example "No debts yet." It also shows the Start month, for example "Balances from December 2026".
- **AC-2**: Each row is a button that opens the item's form. It shows:

  | Item        | Second line                                                    | Amount                    |
  | ----------- | -------------------------------------------------------------- | ------------------------- |
  | Earner      | Gross pay                                                      | gross pay, "a month"      |
  | OtherIncome | After tax                                                      | monthly amount, "a month" |
  | Expense     | the ExpenseCategory                                            | monthly amount, "a month" |
  | Debt        | its type and APR, for example "Mortgage · 6% APR"              | balance                   |
  | Account     | its type and contribution, for example "HSA · $150.00 a month" | balance                   |
  | Asset       | its Equity if it is linked, for example "Equity $125,000.00"   | market value              |

- **AC-3**: The Sankey has a "Your numbers" link, and `/numbers` has a "See your month" link back. Without a profile, `/numbers` goes to `/start`.

**Adding and editing**

- **AC-4**: Each form has exactly the fields in the table under "Fields". It opens with the stored values, or empty when adding. Fields that don't apply to the chosen type are not shown.
- **AC-5**: Save validates the whole profile and stores it in one `profileRepository.update()`. It then closes the sheet and shows "Saved on this device." A Save that can't be stored changes nothing, keeps the typed values and shows the reason, next to its field when the problem belongs to one field.
- **AC-6**: For every valid item, opening its form and saving without a change stores an equal item. Editing an item never changes its id or its place in the list, so links and Changes that point to it keep working.
- **AC-7**: An empty name on an Expense, Debt or Account is stored as its category or type, for example "Groceries" or "Credit card". Earners, OtherIncomes and Assets need a name.
- **AC-8**: Given `starterProfile`, when the user adds a `401k` with a contribution of 30,000, "Mostly stocks", and an EmployerMatch of 50% on the first 6% of pay, then the Sankey shows federal tax 38,233, Take-home pay 393,517, an EmployerMatch of 15,000, the Account at 45,000 and Unallocated 243,467.
- **AC-9**: The allocation offers "All stocks" (10,000/0/0), "Mostly stocks" (8,000/2,000/0), "Half stocks, half bonds" (5,000/5,000/0), "All cash" (0/0/10,000) and "Enter percentages". A new Account has nothing selected, except "All cash" for `savings`. An existing Account shows the matching choice, or its percentages when none matches.
- **AC-10**: A `401k` or `roth-401k` belongs to an Earner. With one Earner, the form fills this in and doesn't ask. With two, it asks "Whose paycheck?" with nothing selected. An `hsa` asks how it is funded: from a paycheck before tax, or from the user's own money.

**Second Earner**

- **AC-11**: "Add earner" is offered while there is one Earner. If the FilingStatus isn't `married-filing-jointly`, the form says that saving changes it, and names the current one. Save stores both in one step. Given `starterProfile`, adding "Sam" at 300,000 gives federal tax 59,667, Social Security 49,600, Medicare 11,600, Take-home pay 679,133 and Unallocated 529,083.

**Mortgage and housing**

- **AC-12** (H1): Given `starterProfile`, when the user adds a mortgage (balance 20,000,000, APR 600, 360 months left), then the form asks whether the payment is already in "Housing ($1,500.50)". Nothing is selected, and an answer is required.
  - Yes: the form says "Housing changes from $1,500.50 to $301.40." Save stores the Debt and sets Housing to 30,140. Unallocated stays 269,867.
  - No: Housing stays 150,050, and Unallocated becomes 149,957.
- **AC-13**: The question appears only when adding a mortgage and at least one `housing` Expense is more than 0. With several of them, the user picks one.

**Equity**

- **AC-14** (E1–E4): Equity = market value − balance of the linked Debt. For `sampleProfile`, the home's Equity is 12,500,000. The Asset form shows it as soon as a Debt is linked and the market value is valid.

**Removing**

- **AC-15**: Every form for an existing item has a Remove button, except the last Earner's. It opens a confirmation in the same sheet, "Remove Home loan?", with "Remove" and "Keep". Nothing changes until "Remove" is tapped.
- **AC-16**: The confirmation names everything else that changes: the Asset that loses its link, and how many Changes go too. For `sampleProfile` and the home loan: "Home stays, without a linked debt." and "1 change in your scenario is removed too."
- **AC-17**: Removing an Earner who has linked Accounts requires a choice, with nothing selected: remove those Accounts too, or move them to the other Earner. Moving changes only their `earnerId`. Removing also removes their Changes. The FilingStatus stays, and the confirmation says so.
- **AC-18**: `removeEarner`, `removeOtherIncome` and `removeAsset` return a new profile without that item, and mutate nothing. For every valid profile with two Earners, removing one together with their Accounts gives a valid profile.

**Updating balances and the Start month**

- **AC-19**: When the current calendar month is after the Start month, the Sankey and `/numbers` say "Your balances are from December 2026." with an "Update balances" button. Otherwise neither shows it.
- **AC-20** (M1): "Update your balances" has one field per Debt, Account and Asset. Amortized Debts start with the estimated balance after the months that passed, marked as an estimate. Everything else starts with the stored amount. For `sampleProfile` opened in March 2027, the home loan starts at 19,939,970 and the credit card at 500,000.
- **AC-21** (M1, M2): "Save as March 2027" sets the Start month to `2027-03`, stores every balance as shown, and lowers the remaining term of each loan stored with a `term` by the months that passed (360 → 357). Pay, contributions, Expenses and payments don't change.
- **AC-22** (M1, M2): Changes keep their calendar date. For N months:
  - a Change that starts later moves from Period p to p − N;
  - one that already started and still applies starts at Period 0;
  - a `lump-sum` in the past, and a `recurring` ExtraPayment that has ended, are removed.
- **AC-23**: Editing one item never moves the Start month. Its field is labeled with the month, for example "Balance in December 2026". When a later month has begun, the form says so and links to "Update balances".
- **AC-24**: `moveStartMonth` is pure and never moves backward. For every valid profile and later month, the result is a valid profile, no loan balance is higher than before, and Earners, OtherIncomes, Expenses, Accounts, Assets and Assumptions are equal.

**Shortcuts on the Sankey**

- **AC-25**: Node sheets get buttons that open the item forms. They replace the Node sheet:

  | Sheet                    | Buttons                                                     |
  | ------------------------ | ----------------------------------------------------------- |
  | Gross pay                | Edit each Earner; Add earner, if there is one Earner        |
  | Benefit premiums         | Edit each Earner                                            |
  | Other income             | Edit each OtherIncome; Add other income                     |
  | An ExpenseCategory       | Edit each Expense; Add expense, with this category selected |
  | A Debt, an Account       | Edit details                                                |
  | Employer match           | Edit each Account that has one                              |
  | Unallocated, Shortfall   | "Your numbers" link                                         |
  | Take-home pay, the taxes | none                                                        |

- **AC-26**: Everything spec 005 says about those sheets still holds: amounts, breakdown, Tip, and the quick amount fields.

**Data, layout and docs**

- **AC-27**: The Dexie version, the stored shape, `package.json` and the lockfile are unchanged. The Zustand store holds only which form is open. No request carries user data.
- **AC-28**: At 375px and 320px, nothing scrolls sideways, and every row, button, choice and field is at least 44px tall.
- **AC-29**: product.md contains the changed term exactly as above, and `docs/decisions/0022-editing-the-financial-profile.md` exists with `Status: Proposed`.

### Fields

| Item        | Fields                                                                                                                                                                                                                                             |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Earner      | Name · Gross monthly pay · Benefit premiums a month                                                                                                                                                                                                |
| OtherIncome | Name · Monthly amount after tax                                                                                                                                                                                                                    |
| Expense     | Category · Name · Monthly amount                                                                                                                                                                                                                   |
| Debt        | Type (Credit card, Mortgage, Auto loan, Student loan) · Name · Balance · APR · for a card: Minimum payment or Fixed amount, and the amount · for a loan: Months left or Monthly payment, and its value · for a new mortgage: the question of AC-12 |
| Account     | Type · Name · how an `hsa` is funded · Whose paycheck (two Earners) · Balance · Monthly contribution · Allocation · for a 401(k): EmployerMatch, none or 1–3 tiers                                                                                 |
| Asset       | Name · Market value · Linked debt (only if there is a Debt to link)                                                                                                                                                                                |

## Edge cases

- **EC-1**: A list at its cap (2 Earners, 100 Expenses, 20 of each other kind) → no Add button in that section or Node sheet. For lists other than Earners, a line says "You've reached the limit of 20 debts."
- **EC-2**: APR "0", "24.99" and "99.99" are accepted. "", "-1", "100", "5.125" and "abc" → "Enter an APR from 0 to 99.99, like 24.99."
- **EC-3**: Months left "1" and "600" are accepted. "", "0", "601", "1.5" and "abc" → "Enter whole months from 1 to 600. 30 years is 360."
- **EC-4**: A loan payment that doesn't cover the first month's interest → the schema's message, next to the payment field. APR 0% with a `term` → accepted.
- **EC-5**: A fixed card payment of 0 → refused. Below the MinimumPayment → accepted, and the Node sheet explains it as in spec 005.
- **EC-6**: Percentages that don't add up to 100% → "Allocation must add up to 100%. Yours adds up to 90%." The total is shown while typing. No choice → "Choose how it is invested now."
- **EC-7**: EmployerMatch: a match rate outside 0.01–200%, a share of pay outside 0.01–100%, or shares that add up to more than 100% → refused with a message. With 3 tiers, "Add another tier" is gone. With 1 tier, it can't be removed. "No match" removes the rule.
- **EC-8**: A contribution, premium or pay that makes PreTaxDeductions more than gross pay, also after moving Accounts to the other Earner → "Pre-tax deductions cannot be more than gross pay." Nothing is stored.
- **EC-9**: An amount the engine can't handle → "That amount is too large to estimate." Nothing is stored.
- **EC-10**: Names: spaces around are trimmed, 61 characters are refused, `<b>Rent</b>` is plain text, and two items may have the same name.
- **EC-11**: Tapping Save twice while adding → one item.
- **EC-12**: The item was removed in another tab while its form is open → the sheet closes, and nothing is recreated.
- **EC-13**: The same item was edited in another tab → the last Save counts for that item. Edits to other items survive.
- **EC-14**: Closing a form with unsaved changes (Close, Escape or a tap outside) → "Discard your changes?" with "Keep editing" and "Discard". Without changes, it closes at once. The Sankey's quick amount fields keep dropping changes, as in spec 005.
- **EC-15**: Changing a type → values that both types share stay. Fields that no longer apply, such as the EmployerMatch of an account that becomes an IRA, are not stored.
- **EC-16**: Adding or removing an Earner while there are TaxOverrides → they stay, and a line says "Your own tax amounts stay the same. Check that they still fit."
- **EC-17** (E2): A Debt larger than the market value → negative Equity, for example "-$7,000.00". (E4) A linked Debt with balance 0 → Equity equals the market value.
- **EC-18**: A Debt already linked to another Asset isn't offered. Without any Debt to link, the field isn't shown.
- **EC-19** (H2, H3): A mortgage payment equal to or more than the chosen Housing Expense → that Expense becomes 0, never negative, and stays in the list.
- **EC-20** (M5): A `term` loan whose last month has passed → its estimate is 0 with 1 month left. A balance above 0 for it → "This loan's term has ended. Enter 0, or change its months left first."
- **EC-21** (M3, M4): A loan stored with a `payment` → estimated with that payment, down to 0. A 0% loan → estimated without interest.
- **EC-22**: More than 600 months since the Start month → loans are estimated over 600 months, and the Start month still moves to the current month.
- **EC-23**: The device's month is before the Start month, or after 2099 → no update is offered.
- **EC-24**: A profile without Debts, Accounts and Assets → the sheet says "You have no balances yet." and can still be saved, so new balances belong to the current month.
- **EC-25**: The Start month was already moved in another tab → the balances as shown are stored, and terms and Changes don't move a second time.
- **EC-26**: Two Changes that set the same Expense or contribution and have both started → only the later one stays, at Period 0. A `recurring` ExtraPayment that ends in the new Start month stays for that one Period.
- **EC-27**: After removing an item, its row is gone → focus moves to the screen's heading. After adding, it goes back to the Add button, or to the heading if that button is gone.
- **EC-28**: Stored data that fails validation → `/numbers` shows the message of spec 005, EC-9. While loading → "Loading…".
- **EC-29**: In the update form, a balance for which a loan's payment no longer covers the interest → the message appears next to that loan.

## Copy and education constraints

No copy uses "will" or "guaranteed", recommends an allocation, or tells the user what to do. Estimated balances are always called estimates.

| Where                               | Text                                                                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Gross monthly pay                   | Before taxes and deductions.                                                                                              |
| Benefit premiums                    | Health, dental or vision premiums taken from this paycheck before tax.                                                    |
| Monthly amount after tax            | For example side income or child support, after any tax.                                                                  |
| APR                                 | The yearly interest rate on your statement.                                                                               |
| Card: Minimum payment               | Finxo estimates it: this month's interest plus 1% of the balance, at least $25.                                           |
| Loan: Months left                   | Finxo estimates the payment from it. 25 years is 300 months.                                                              |
| Loan: Monthly payment               | Principal and interest only, without property tax or insurance.                                                           |
| Mortgage question                   | Is this payment already in one of your housing expenses?                                                                  |
| Mortgage answers                    | Yes, in Housing ($1,500.50) · No, it's separate                                                                           |
| HSA: from a paycheck                | Taken out before tax.                                                                                                     |
| HSA: from your own money            | Paid from take-home pay. Finxo leaves out the tax deduction this can bring.                                               |
| Monthly contribution                | What you put in, without any employer match. Finxo doesn't check yearly IRS limits.                                       |
| Allocation                          | How is it invested now? Your statement or your plan's website shows the mix.                                              |
| EmployerMatch                       | Your employer adds [50]% of what you put in, up to [6]% of your pay. Next tiers: Then [50]% on the next [2]% of your pay. |
| Market value                        | What it could sell for today, not what you paid.                                                                          |
| Linked debt                         | The loan that paid for it. Equity is the market value minus what you still owe.                                           |
| Second Earner                       | Two earners are estimated as Married filing jointly. Saving changes your filing status from Single.                       |
| Removing an Earner                  | Your filing status stays Married filing jointly. You can change it in the tax settings.                                   |
| Moving Accounts to the other Earner | Any employer match is then estimated from Sam's pay.                                                                      |
| Update your balances                | From December 2026 to March 2027. Pay, expenses and contributions stay the same.                                          |
| An estimated loan                   | Estimated after 3 payments. Your statement has the exact balance.                                                         |
| A loan with a `term`                | 357 months left after this update.                                                                                        |
| A form in a later month             | Your balances are from December 2026. To enter today's, update them all first.                                            |

Names: 401(k) · Roth 401(k) · Traditional IRA · Roth IRA · HSA · Brokerage · Savings, and the four Debt types under "Fields". ExpenseCategories and FilingStatuses keep their names from spec 005.

Candidate GlossaryTerms for a later spec: APR, principal, employer match, allocation, equity, HSA.

## Decisions log

- Q: Where are items managed? → A: A new "Your numbers" screen, plus shortcuts in the Sankey's sheets. (user)
- Q: How does the Start month move? → A: Only when all balances are updated together. Editing one item never moves it. (user)
- Q: What happens to linked Accounts when an Earner is removed? → A: The user chooses: remove them, or move them to the other Earner. (user)
- Q: A mortgage that is already in the housing Expense? → A: Ask in the form when adding it, and lower that Expense by the payment. (user)
- Q: Adding a second Earner while the FilingStatus isn't joint? → A: Switch it in the same Save, and say so. (user)
- Q: How is an allocation entered? → A: Plain descriptions plus exact percentages, nothing preselected except all cash for savings. (user)
- Q: What do the fields of the update form start with? → A: Estimates for loans, stored amounts for the rest. (user)
- Q: Equity and Net worth? → A: Equity per linked Asset. Net worth waits for Projections. (user)
- Q: Changes that already started when the Start month moves? → A: Keep the ones that still apply, from the new Start month. Remove finished ones. (user)
- Confirmed by the user in the scope summary:
  - a confirmation before removing, and no undo;
  - a question before dropping unsaved changes in the item forms;
  - an empty name on an Expense, Debt or Account becomes its category or type;
  - the last Earner can't be removed;
  - the out-of-scope list, and no migration or new dependency.
- Chosen by Claude, because the user delegated implementation details and form ergonomics, and open to change at review:
  - the forms are bottom sheets, like the sheets of spec 005;
  - all copy, hints and error messages;
  - the last Save counts when one item is edited in two tabs (EC-13);
  - any Debt can be linked to an Asset, not only loans;
  - a Debt or Account can change its type later (EC-15);
  - TaxOverrides stay when Earners change (EC-16);
  - when two Changes that both started set the same amount, the later one stays (EC-26).
