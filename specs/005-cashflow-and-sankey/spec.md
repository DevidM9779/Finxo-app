# 005. Monthly cash flow and the interactive Sankey

- Status: Approved
- Date: 2026-12-24
- Product area: Today's Sankey · MVP (also uses Debts, Accounts and investments, and Education)
- OnboardingPath: both

## What

The app's home screen becomes a Sankey diagram of the user's month: gross pay → taxes and pre-tax deductions → take-home pay → expenses, debt payments, savings and what is left.

- **An engine function** derives a **FlowGraph** (every Node and Flow of one month) from the FinancialProfile. It reuses the tax, debt and EmployerMatch engines and always balances.
- **An interactive diagram**, laid out with d3-sankey and drawn as React SVG, designed for a 375px phone.
- **A bottom sheet** opens when a Node or Flow is tapped. It shows how the amount is made up, a Tip, and fields to edit amounts that are already in the profile.
- **Live from the device.** The screen reads the FinancialProfile from Dexie. Saving in the sheet updates the diagram.

## Why

- Journey 2, _See today_: users have entered numbers but have never seen them as one picture.
- Principle 6, _Value before effort_: two rough numbers are enough for a first Sankey, taxes included.
- Principle 1, _Show, don't lecture_: pre-tax savings visibly leave before taxes (ADR 0013), and a Shortfall is visible as money that has to come from somewhere.
- The current "Left after housing" card ignores taxes, so it overstates what is left.

## Glossary

- Uses: FinancialProfile, Node, Flow, NodeKind, Earner, OtherIncome, Expense, ExpenseCategory, Debt, MinimumPayment, Account, EmployerMatch, PreTaxDeduction, TaxEstimate, TaxOverride, FilingStatus, Assumptions, Period, Start month, Scenario, Change, Tip, Cents, Basis points.
- New terms (added to product.md by Task 1):
  - **FlowGraph**: every Node and Flow of one month, derived from the FinancialProfile. In v1 it covers Period 0, without a Scenario's Changes. It always balances: Take-home pay sends out exactly what it receives.
  - **Unallocated**: the part of Take-home pay that isn't going to any Expense, Debt or Account in the FinancialProfile.
  - **Shortfall**: the monthly amount by which outflows are more than Take-home pay. It is shown as money flowing in, because it has to come from somewhere, such as savings or new debt.
- Changed terms (Task 1):
  - **Node**: add two NodeKinds: `unallocated` (see Unallocated) and `shortfall` (see Shortfall). Add to `asset`: "It has no monthly Flow, so a FlowGraph doesn't contain it."
  - **Flow**: add this sentence: "A Debt's Flow is its full regular payment for the month, not only the MinimumPayment."

## Scope

### In scope

- `src/schemas/flowGraph.ts`: the FlowGraph schema. Types come from `z.infer`.
- `src/engine/cashflow/`: `buildFlowGraph` and the first payment of a Debt.
- `src/features/sankey/`: layout, diagram, list view, bottom sheet, editing, and a small Zustand store for the selection.
- Routes: `/` (Sankey) and `/start` (the existing quick-start form). The "Left after housing" card is removed.
- Shared pieces: a bottom sheet in `src/ui/`, percentage parsing, a hook that reads the profile, and Node colors.
- Docs: Glossary changes and draft ADR 0021 (Proposed).

### Out of scope

- Adding, removing or renaming items. Editing a balance, APR, remaining term, allocation or EmployerMatch, or switching a card between minimum and fixed payments. These come with the item forms (spec 006).
- Assets, Equity and Net worth. They have no monthly Flow.
- Applying a Scenario's Changes, Projections, and any month other than Period 0.
- Dragging Flows, and updating the diagram while the user is still typing.
- Tap-to-define GlossaryTerms, Insights, and Tips anywhere other than the sheet.
- A yearly view, zooming, exporting the diagram as an image, and a dark mode switch.
- Backup screens and a recovery screen for invalid stored data.

## Acceptance criteria

Amounts are Cents per month, rates are bps. `sampleProfile` is the test profile from spec 004. Cases F1–F9 are the golden cases in plan.md, computed by an independent script.

**Engine: deriving the FlowGraph**

- **AC-1** (F1): For `sampleProfile`, `buildFlowGraph` returns exactly these Flows:
  - from `gross-pay`: 583,313 to Take-home pay, 50,000 to the 401(k), 15,000 to the HSA, 5,000 to benefit premiums, 87,017 to federal tax, 48,360 to Social Security and 11,310 to Medicare;
  - 40,000 from Other income to Take-home pay, and 24,000 from Employer match to the 401(k);
  - from Take-home pay: 50,000 to `housing`, 60,000 to `groceries`, 45,000 to `dining`, 119,910 to the home loan, 15,000 to the credit card, 10,000 to the Roth IRA and 323,403 to Unallocated.
- **AC-2** (F2): Given gross pay 500,000, `single`, state tax 500 bps and housing 450,000, then Take-home pay is 394,917, and a Shortfall of 55,083 flows into it. Unallocated is 0.
- **AC-3** (F3): Two Earners (1,600,000 and 600,000) share one Gross pay Node of 2,200,000. Take-home pay is 1,606,292. A card with a fixed payment of 30,000 receives 30,000, not its MinimumPayment of 15,000.
- **AC-4** (F4, F5, F6): When gross pay can't cover the taxes, Take-home pay covers the rest:
  - gross 100,000 with a federal TaxOverride of 200,000: Gross pay sends 100,000 to federal tax. Take-home pay has the amount −107,650, receives a Shortfall of 107,650, and sends 100,000 to federal tax, 6,200 to Social Security and 1,450 to Medicare.
  - the same with an OtherIncome of 150,000: Take-home pay is 42,350, Unallocated is 42,350, and there is no Shortfall.
  - gross 100,000, all of it contributed to a 401(k), with housing 20,000: Take-home pay is −7,650 and the Shortfall is 27,650.
- **AC-5** (F7): A `roth-401k` contribution flows from Take-home pay. Its EmployerMatch flows straight into the Account and is never part of Gross pay or Take-home pay.
- **AC-6**: A Debt's Flow equals the Period 0 `payment` of its DebtSchedule. Its Node also carries that Period's interest and, for a `revolving` Debt, the MinimumPayment. For the debt fixtures: G1 119,910 (interest 100,000), G10 15,000 (interest 10,000), G11 30,000 (MinimumPayment 15,000), G12 15,000.
- **AC-7**: For every valid profile:
  - Take-home pay sends out exactly what it receives, and Gross pay sends out exactly its amount;
  - at most one of Unallocated and Shortfall is more than 0;
  - Unallocated − Shortfall = the TaxEstimate's `takeHomePay` + OtherIncomes − Expenses − Debt payments − contributions made from Take-home pay;
  - every Flow is more than 0, connects two Nodes in the graph, and is the only Flow between them.
- **AC-8**: `buildFlowGraph` is pure and never rounds. Scenarios, Assets, birth year, target age and the growth Assumptions never change its result.
- **AC-9**: The Nodes always come in this order: Take-home pay, Gross pay, Other income, Employer match, Shortfall, Accounts funded before tax, benefit premiums, the four taxes, ExpenseCategories, Debts, Accounts funded from Take-home pay, Unallocated.
  - Gross pay, Take-home pay, benefit premiums, the four taxes and Unallocated are always present, even at 0. So are every Debt and Account.
  - An ExpenseCategory is present when it has an Expense, Other income when there is an OtherIncome, Employer match when an Account has one, and Shortfall when it is more than 0.

**Layout**

- **AC-10**: For every FlowGraph and every width from 288 to 736 px, each Node with a Flow has a touch area at least 44px tall. Touch areas in one column don't overlap, Nodes keep the order of AC-9, and nothing is placed outside the diagram's width and height.
- **AC-11**: The diagram has at most 3 columns. Its height is 240px plus 44px for each Node in the fullest column (548px for `sampleProfile`). The page scrolls vertically and never horizontally.
- **AC-12**: A Flow is drawn as a filled ribbon that starts and ends exactly at its Nodes' edges and is at least 1px thick.

**Screen**

- **AC-13**: Given no saved profile, when the user opens `/`, then the quick-start form appears at `/start`. Given a saved profile, `/` shows the Sankey. `/start` always shows the form, filled in if a profile exists.
- **AC-14**: Given a new device, when the user saves a gross monthly income of 5,000 and housing of 1,500.50, then the Sankey opens and shows Gross pay $5,000.00, Federal tax $418.33, Social Security $310.00, Medicare $72.50, Take-home pay $4,199.17, Housing $1,500.50 and Unallocated $2,698.67. After a reload it shows the same.
- **AC-15**: Each Node in the diagram shows its name and exact amount as text. It is a button whose accessible name holds the full name and amount, for example "Housing, $500.00 a month".
- **AC-16**: Above the diagram, a line shows the tax year, FilingStatus and state tax rate, for example "Estimated with 2026 tax rules · Single · 0% state tax", with a "Change" button that opens the tax settings. When the state rate is 0 and there is no state TaxOverride, a note says that most states tax pay.
- **AC-17**: When there is a Shortfall, a line above the diagram states it with a warning icon, for example "An estimated $550.83 a month more goes out than comes in."
- **AC-18**: "All amounts as a list" is closed at first. Opened, it shows every Node of the FlowGraph under headings, including Nodes at $0.00. Each row opens the same sheet as its Node.

**Bottom sheet**

- **AC-19**: Tapping a Node, or pressing Enter or Space on it, opens its sheet. Tapping a Flow opens the sheet of its target. The exceptions are Flows from Other income and Shortfall, which open their source. Close, Escape or a tap outside closes the sheet, and focus returns to where it was.
- **AC-20**: The sheet shows the Node's name, its amount, its breakdown (table below) and one Tip.
- **AC-21**: The sheet edits these amounts, which are already in the profile: each Earner's gross pay and benefit premiums, each OtherIncome, each Expense, each Account's contribution, a card's fixed payment, and the monthly payment of a loan that is stored with one. Save writes only the fields the user changed, in one `profileRepository.update()`, closes the sheet, shows "Saved on this device." and updates the diagram.
- **AC-22**: A tax sheet edits the FilingStatus, the state tax rate (0% to 20%, at most 2 decimals) and the TaxOverride of that tax. An empty TaxOverride field means "use the estimate". The "Change" button opens the same form without a TaxOverride field. For the profile of AC-14, a state rate of 5% changes Take-home pay to $3,949.17 and Unallocated to $2,448.67.
- **AC-23**: A Save that would make the profile invalid stores nothing. The sheet stays open with the typed values and shows the reason, for example "Pre-tax deductions cannot be more than gross pay."
- **AC-24**: Sheets for Take-home pay, Employer match, Unallocated, Shortfall, a card on the `minimum` plan and a loan stored with a `term` have no fields and no Save button.

| Sheet                    | Breakdown                                                                                                                                                                                                      |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gross pay                | each Earner's pay                                                                                                                                                                                              |
| Other income             | each OtherIncome                                                                                                                                                                                               |
| Employer match           | each Account's EmployerMatch                                                                                                                                                                                   |
| Take-home pay            | gross pay − pre-tax deductions − taxes + other income; then expenses, debt payments, savings and investments, and Unallocated or Shortfall. For `sampleProfile`: 800,000 − 70,000 − 146,687 + 40,000 = 623,313 |
| A tax                    | the amount, whether it is an estimate or the user's own amount, and the tax year                                                                                                                               |
| An ExpenseCategory       | each Expense                                                                                                                                                                                                   |
| Benefit premiums         | each Earner's premiums                                                                                                                                                                                         |
| A Debt                   | payment, interest part, principal part, balance, APR, and the MinimumPayment (card) or remaining term (loan with a `term`)                                                                                     |
| An Account               | the user's contribution, the EmployerMatch if there is one, and the balance                                                                                                                                    |
| Unallocated or Shortfall | take-home pay, expenses, debt payments, and savings and investments                                                                                                                                            |

**Data and docs**

- **AC-25**: The Dexie version, the stored shape, `package.json` and the lockfile are unchanged. The Zustand store holds only what is selected, never profile data. The screen makes no network request with user data.
- **AC-26**: product.md's Glossary contains the new and changed terms exactly as above, and `docs/decisions/0021-flow-graph.md` exists with `Status: Proposed`.

## Edge cases

- **EC-1** (F8): Gross pay 0 and nothing else → there are no Flows. Instead of a diagram, the screen says "Add your gross pay to see where your money goes." with a button that opens the Gross pay sheet.
- **EC-2**: An item at 0 → it has a Node but no Flow. It isn't drawn, but it is in the list and can be edited there.
- **EC-3** (F9): Outflows exactly equal to Take-home pay → neither Unallocated nor Shortfall is drawn.
- **EC-4**: A Debt with balance 0 → payment 0. Its Tip says that nothing is owed.
- **EC-5**: A card's fixed payment below its MinimumPayment → the MinimumPayment flows, and the sheet says why.
- **EC-6** (debt G24): A loan in its last month → the Flow is the balance plus interest (1,005,000), never more than is owed.
- **EC-7**: A TaxOverride of 0 → that tax is 0 and is marked as the user's own amount. It is different from an empty field.
- **EC-8**: Amounts so large that the engine throws a `RangeError` → a Save in the sheet is refused with "That amount is too large to estimate." If such a profile is already stored, for example from the quick-start form, the screen shows the same message with a link to `/start`.
- **EC-9**: Stored data that fails validation → both routes show "The numbers saved on this device can't be read. Nothing was changed or deleted." and never crash.
- **EC-10**: Names too long for the diagram → shortened with "…" in the diagram, and complete in the list, the sheet and the accessible name. A name such as `<b>Rent</b>` appears as plain text.
- **EC-11**: A profile at its caps (10 ExpenseCategories, 20 Debts, 20 Accounts funded from Take-home pay, and Unallocated) → 51 rows and 2,484px, with every touch area still at least 44px.
- **EC-12**: A Flow of 1 Cent next to a Flow of $100,000 → it is drawn 1px thick, and its Node can still be tapped.
- **EC-13**: A 320px phone → the diagram fits in 288px, with shorter names.
- **EC-14**: The item was removed in another tab while its sheet is open → the sheet closes, and nothing is recreated.
- **EC-15**: The tapped Node is no longer drawn after Save, because its amount is now 0 → focus moves to the screen's heading.
- **EC-16**: Changing the FilingStatus away from `married-filing-jointly` with two Earners → refused with "Only married-filing-jointly can have two earners."
- **EC-17**: A loan payment that doesn't cover the interest, or a fixed card payment of 0 → refused with the schema's message.
- **EC-18**: State rate "", "5.125", "-1", "21" or "abc" → "Enter a percentage from 0 to 20, like 5.25." "0", "5", "5.25" and "20" are accepted.
- **EC-19**: Closing the sheet with unsaved changes → they are dropped without a question. The next time it opens, it shows the stored values.
- **EC-20**: An unknown URL → `/`.
- **EC-21**: While the profile is loading → "Loading…". The redirect to `/start` happens only once it is certain that no profile exists.

## Copy and education constraints

Every amount on this screen depends on an estimate, so the estimate line (AC-16) is always visible, next to its Assumptions. No copy uses "will" or "guaranteed", and none tells the user what to do. Schema messages are shown as they are.

**Names.** Accounts, Debts, Expenses, Earners and OtherIncomes use the user's own names. Everything else:

| Node                          | Name                                                                                                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `income`                      | Gross pay · Other income · Employer match                                                                              |
| `pool`                        | Take-home pay                                                                                                          |
| `tax`                         | Federal tax · Social Security · Medicare · State tax                                                                   |
| `expense`                     | Housing · Utilities · Groceries · Dining · Transportation · Healthcare · Insurance · Childcare · Subscriptions · Other |
| `expense`, benefit premiums   | Benefit premiums                                                                                                       |
| `unallocated`, `shortfall`    | Unallocated · Shortfall                                                                                                |
| List headings (in this order) | Income · Before tax · Taxes · Take-home pay · Expenses · Debt payments · Savings and investments · What's left         |

**Tips.** Amounts in a Tip come from the FlowGraph.

| Sheet                      | Tip                                                                                                                                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gross pay                  | This is your pay before anything is taken out. Pre-tax deductions and taxes come out first.                                                          |
| Other income               | Enter this after tax. It goes straight into take-home pay, so the tax estimate leaves it out.                                                        |
| Employer match             | Your employer adds this on top of your pay. How much depends on what you contribute.                                                                 |
| Take-home pay              | This is what's left of your pay after pre-tax deductions and taxes, plus any other income. Spending, debt payments and other savings come out of it. |
| Federal tax                | Federal income tax goes up in steps: each higher slice of income has its own rate. Pre-tax 401(k) contributions lower the income it applies to.      |
| Social Security            | This is a fixed share of your pay, up to a yearly limit. Pre-tax 401(k) contributions don't lower it.                                                |
| Medicare                   | This is a fixed share of your pay, with a little extra above a high income. Pre-tax 401(k) contributions don't lower it.                             |
| State tax                  | Finxo uses one flat rate for your state. Real state rules can differ.                                                                                |
| An ExpenseCategory         | Small monthly amounts add up: $100 a month is $1,200 a year.                                                                                         |
| Benefit premiums           | These come out before tax, so they can lower your take-home pay by less than they cost.                                                              |
| A Debt                     | An estimated $100.00 of this payment is interest. It doesn't lower what you owe.                                                                     |
| A Debt with no interest    | This debt has no interest this month, so the whole payment lowers what you owe.                                                                      |
| A Debt with balance 0      | Nothing is owed on this debt.                                                                                                                        |
| An Account, before tax     | This goes in before income tax, so it can lower your take-home pay by less than you put in.                                                          |
| An Account, from take-home | This comes out of your take-home pay, after tax.                                                                                                     |
| Unallocated                | This money isn't assigned to anything yet. Some of it may be spending you haven't entered.                                                           |
| Shortfall                  | More goes out than comes in. In real life, the gap usually comes from savings or new debt.                                                           |

**Other lines**

- State rate at 0: "State tax is set to 0%. Most states tax pay, so your real take-home pay could be lower."
- A fixed card payment below the minimum: "The minimum on this card is an estimated $150.00, so the picture uses that instead of $100.00."
- Save failed for another reason: "Could not save. Please try again."

Color is never the only signal: every Node has a text label, and Shortfall also has an icon.

## Decisions log

- Q: What can the user do after tapping a Node? → A: Inspect it and edit amounts that already exist, including the tax settings. Adding and removing items is spec 006. (user)
- Q: How much detail on a 375px phone? → A: One Node per tax, Debt and Account, and Expenses grouped by category. (user)
- Q: What if more goes out than comes in? → A: A red Shortfall Node that flows into Take-home pay, plus a line above the diagram. (user)
- Q: Which amount flows to a Debt? → A: The full payment, not only the minimum. The nodes are called debt payments. (user)
- Q: Where does the Sankey live? → A: At `/`. The form moves to `/start`, and the "Left after housing" card is removed. (user)
- Q: Which Debt and Account fields can be edited? → A: Monthly amounts only. (user)
- Q: How much teaching? → A: One Tip per kind of Node. GlossaryTerms get their own spec. (user)
- Q: What is the bottom sheet built on? → A: The browser's `<dialog>`, with no new dependency. (user)
- Confirmed by the user in the scope summary:
  - both Earners share one Gross pay Node, because the tax estimate is for the household;
  - one Node each for Other income and Employer match;
  - taxes that gross pay can't cover flow from Take-home pay;
  - the list view with $0 items, the estimate line and the note about 0% state tax;
  - the three new Glossary terms and draft ADR 0021;
  - the out-of-scope list.
- Chosen by Claude while writing, and open to change at review:
  - the wording of the names, Tips and messages;
  - amounts in the diagram show cents, because rounding for display would make Nodes not add up;
  - taxes are covered by gross pay in the order federal, Social Security, Medicare, state (AC-4);
  - unsaved changes are dropped without a question (EC-19);
  - benefit premiums are always in the list, so they can be entered before spec 006.
