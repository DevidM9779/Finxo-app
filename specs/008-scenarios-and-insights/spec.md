# 008. Scenarios and Insights

- Status: Approved.
- Date: 2026-12-27
- Product area: Projections and scenarios · MVP (also the two Insights of Debts)
- OnboardingPath: both

## What

Users try out changes and see what they do over decades, compared with changing nothing.

- **An engine** that applies a Scenario's Changes month by month, and compares the result with the Baseline in the same simulated markets.
- **"Try changes"**, a new screen where users add, edit and remove Changes, with the Comparison below: Net worth, payoff dates, interest, Equity and Accounts, side by side.
- **"What this debt costs"**, a new screen per Debt with a live Insight. For a loan: how much of every payment is interest. For a card: the MinimumPayment against higher payments. Both follow an extra payment while it is typed.
- **"Try a change"** in the Sankey, on Debts, Expenses and Accounts.

## Why

- Journeys 4 and 5, _Play_ and _Compare_, are the point of the product. Until now Finxo shows only what happens if nothing changes.
- Principle 1, _Show, don't lecture_: "9 years sooner, and an estimated $47,206 less interest" teaches more than advice.
- Principle 4, _Estimates, never promises_: the difference in Net worth is a Band too, not one number.
- Principle 7, _One picture, many lenses_: the Insight, the Comparison and the Baseline use the same DebtSchedules, so their figures agree.
- ADR 0013 wants to show that pre-tax contributions cost less Take-home pay than they put in. A Scenario can show exactly that: $150.00 more in the 401(k) takes an estimated $117.00 out of Take-home pay.

## Glossary

- Uses: FinancialProfile, Baseline, Scenario, Change, ExtraPayment, Projection, Comparison, Insight, Tip, Band, MarketPath, Horizon, Period, Start month, Today's dollars, Nominal, Net worth, Equity, Asset, Debt, DebtSchedule, LoanType, MinimumPayment, Account, AccountType, EmployerMatch, Expense, ExpenseCategory, Earner, PreTaxDeduction, TaxEstimate, TaxOverride, Take-home pay, SpareCash, SpareCashAccount, UncoveredShortfall, ContributionGrowth, Assumptions, Node, Flow, FlowGraph, Backup, Cents, Basis points.
- New terms (added to product.md by Task 1):
  - **NetWorthGap**: in a Comparison, the Scenario's Net worth minus the Baseline's in the same MarketPath, as a Band over all MarketPaths. It isn't the difference between the two Net worth Bands.
  - **MonthlyEffect**: how much a Scenario changes what is left over each month once every Change has started, in the Start month's dollars. One-time ExtraPayments don't count.
  - **DebtInsight**: the DebtSchedules of one Debt next to each other: its regular payment, the same with ExtraPayments and, for a `revolving` Debt, the MinimumPayment only.
- Changed terms (Task 1):
  - **Change**: add these sentences: "A new amount is in the Start month's dollars and rises over time like the amount it replaces. An ExtraPayment stays fixed in Nominal. A new Account in a Scenario is an Account with a balance and contribution of 0 in the FinancialProfile, plus a `contribution-amount` Change."
  - **Comparison**: the difference between a Scenario's Projection and the Baseline's, both simulated in the same MarketPaths (e.g. "interest saved", "debt-free 6 years sooner", the NetWorthGap at target age).

## Scope

### In scope

- `src/engine/scenario/`: applying Changes, the check against gross pay, the MonthlyEffect and the Comparison. `src/engine/loans/`: the DebtInsight.
- `src/schemas/`: the results of a Comparison and a DebtInsight.
- `src/db/`: adding, replacing and removing Changes, and adding an Account for a Scenario.
- The existing worker runs a Comparison too.
- Route `/scenario`, linked from the Sankey, "Your numbers" and "Your future if nothing changes".
- Route `/debt/:debtId`, linked from the Sankey, "Your future if nothing changes" and the Comparison.
- "Try a change" in the sheets of Debt, Expense and Account Nodes.
- Docs: the Glossary and draft ADR 0024 (Proposed).

### Out of scope

- Dragging Flows or Nodes. Everything is tap-to-edit.
- A Sankey with the Changes applied. Today's Sankey still shows Period 0 without them (ADR 0021).
- More than one Scenario, naming or renaming it, and Goals.
- Net worth that follows while typing. The Comparison runs after a Save. Only the DebtInsight is live.
- Changes to income, taxes, Assets or Assumptions, and new Debts, Expenses or Assets in a Scenario.
- Applying a Scenario to the real numbers ("I did this").
- Extra payments that rise with inflation, recast loans, and refinancing.
- Warnings about yearly IRS limits.
- A Dexie migration, new dependencies and config changes.

## Acceptance criteria

Amounts are Cents, rates are bps, and Bands are written p10 / p50 / p90. C1–C3 (Comparison), D1–D5 (DebtInsight) and E1–E5 (gross pay) are golden cases in plan.md. C1 is `sampleProfile` with its stored Scenario: +20,000 a month on the home loan from Period 0, dining out from 45,000 to 30,000 from Period 1, and the 401(k) contribution from 50,000 to 65,000 from Period 12.

**Applying Changes**

- **AC-1** (C1): An `expense-amount` or `contribution-amount` Change replaces the amount from its Period on, until a later Change to the same amount starts. New amounts rise like the ones they replace: Expenses with inflation, contributions with ContributionGrowth. EmployerMatch follows the new contribution.

  | Period | SpareCash, Baseline | SpareCash, Scenario |
  | ------ | ------------------- | ------------------- |
  | 0      | 323,403             | 303,403             |
  | 1      | 324,684             | 319,721             |
  | 12     | 338,856             | 322,255             |
  | 324    | 898,136             | 1,025,377           |

- **AC-2** (C1): Taxes are estimated again for every month from which a pre-tax contribution changes. Take-home pay in the Start month's dollars is 583,313 before Period 12 and 571,613 from Period 12. A TaxOverride stays as entered.
- **AC-3** (C1, C2): ExtraPayments go into the DebtSchedule and come out of SpareCash, up to what is still owed. In C1 the home loan is paid off after 252 Periods instead of 360, with interest of 15,187,618 instead of 23,167,704 (Nominal) and 12,229,162 instead of 16,949,776 (Today's dollars).
- **AC-4** (C2, C3): When SpareCash is negative because of a Change, the rules of ADR 0023 apply: the SpareCashAccount covers it, then it becomes UncoveredShortfall. The Comparison gives the first Period with negative SpareCash for the Baseline and the Scenario: none and 3 in C2, 0 and 0 in C3.
- **AC-5** (C1): Without Changes, the Scenario equals the Baseline and every NetWorthGap is 0. The Baseline of a Comparison equals `projectBaseline`, whose golden cases P1–P5 don't change.

**Comparing**

- **AC-6** (C1): The NetWorthGap is taken per MarketPath, then as a Band. At Period 324 it is 9,498,703 / 14,914,580 / 25,147,908 in Today's dollars and 21,151,402 / 33,211,298 / 55,998,539 in Nominal. The Scenario's Net worth there is 207,306,041 / 264,394,705 / 362,771,087 in Today's dollars.
- **AC-7** (C1–C3): The MonthlyEffect is taken at the last start of a Change that isn't a `lump-sum`. It is the change in Take-home pay minus the changes in after-tax contributions and Expenses, minus the recurring ExtraPayments in force on Debts that aren't paid off yet. It is −16,700 in C1 (Period 12: Take-home pay −11,700 for pre-tax contributions of +15,000), −20,000 in C2 and −5,000 in C3.

**Contributions and gross pay**

- **AC-8** (E1–E5): For every month from which an amount changes, each Earner's pre-tax contributions plus benefit premiums can't be more than their gross pay. Equal is allowed. This is the rule that the FinancialProfile already has, applied to the Scenario. After-tax contributions, such as a Roth 401(k), don't count.
- **AC-9**: Saving a contribution that breaks AC-8 in any month is refused with a message at the amount, and nothing is saved. This also holds when only two Changes together break it.
- **AC-10**: Editing "Your numbers", or restoring a Backup, is never refused because of the Scenario. If the Scenario then breaks AC-8, "Try changes" says which Earner, month and amounts, and shows no Comparison. The Changes stay editable and removable, and the Comparison comes back once it fits.

**Worker**

- **AC-11**: The Comparison runs in the same Web Worker as the Baseline Projection, which parses its input with Zod. A new request, or leaving the screen, stops the one that is running.

**"Try changes"**

- **AC-12**: The Sankey, "Your numbers" and "Your future if nothing changes" have a "Try changes" link to `/scenario`, which links back to all three. Without a profile, `/scenario` goes to `/start`.
- **AC-13**: The screen lists every Change with its item, what changes, and from when. Tapping one opens its form. Buttons add an extra payment, a new amount for an Expense, a new contribution, or an Account. A button is missing when there is nothing it could apply to.
- **AC-14**: An extra payment is every month or one time. A monthly one starts in the Start month or a later one, and lasts until the Debt is paid off or until a month. The other two forms ask for the new monthly amount, show the current one, and have the same choice of start. Each Save writes one Change with one `profileRepository.update()`.
- **AC-15**: The first Change creates the Scenario, named "My scenario". Removing a Change takes one tap in its form. "Remove all changes" asks first.
- **AC-16**: "Add an account" stores an Account with a balance and contribution of 0 and a `contribution-amount` Change from Period 0, in one save. The Baseline's Net worth, Debts and Equity stay exactly the same. The form asks for no balance, and counts a `savings` Account as all cash.

**The Comparison**

- **AC-17** (C1): Net worth at the end of the Horizon is shown for both, in two columns with the three Band labels: $1,956,514 / $2,494,292 / $3,402,716 and $2,073,060 / $2,643,947 / $3,627,711. Below it is the NetWorthGap: +$94,987 / +$149,146 / +$251,479, with a chart of the NetWorthGap from today to the end and "Show as a table" (29 points).
- **AC-18** (C1): Each Debt shows its payoff month and total interest for both, how much sooner it is paid off, and how much less interest it costs: "9 years sooner" and $47,206 for the home loan, and "No change" for the card. Then follow the month in which all Debts are paid off and the interest paid by the end of the Horizon, for both.
- **AC-19** (C1): Equity at the end is shown for both, per Asset with a linked Debt: $307,749 and $325,000. Accounts whose Band at the end differs are listed with both Bands. In C1 these are the 401(k) and the simulated pot.
- **AC-20** (C1): A line gives the MonthlyEffect: "$167.00 a month less". When pre-tax contributions change, a second line compares them with the change in Take-home pay: $150.00 and $117.00.
- **AC-21** (C2, C3): When the Scenario has a month with negative SpareCash, a line names the first one and the SpareCashAccount, and says so if the Baseline has one at least as early. The lines of spec 007 about an empty Account follow when they apply.
- **AC-22**: The toggle between Today's dollars and Nominal of spec 007 changes every projected amount in the Comparison, without a new run. The same choice applies on all screens for the session. The Assumptions are listed and can be changed, as in spec 007, with one more line about ExtraPayments.
- **AC-23**: Without Changes, or without a birth year, the Comparison is replaced by a line that says what is missing, or by the form of spec 007.

**"What this debt costs"**

- **AC-24** (D1): For an `amortized` Debt, a chart shows every payment from Period 0 to payoff, split into interest, principal and extra. A dashed line shows the interest without the extra payment. Payoff month and total interest are shown for "Now" and "With extra": November 2056 and $169,498, and with 20,000 a month November 2047 and $122,292.
- **AC-25** (D1): A line says how much of the first payment is interest ($1,000.00 of $1,199.10), and another from which month more of each payment goes to principal than to interest: June 2045, or May 2036 with the extra payment.
- **AC-26** (D2, D3): For a `revolving` Debt, a chart shows the balance over time, and a table the time to payoff and total interest, for "Minimum only", "Now" if it is a fixed payment, and "With extra". In D2, 5,000 a month on top of the minimum shortens 234 Periods to 67, and the interest falls from 749,915 to 292,781 in Today's dollars.
- **AC-27**: The amounts, months and chart follow the "Extra a month" field while the user types, on the main thread, without saving. The field starts with the Scenario's monthly extra payment on this Debt from Period 0 without an end, if there is one. The Scenario's other ExtraPayments on this Debt always count in "With extra" and are listed.
- **AC-28**: "Add to my scenario" stores the amount as an ExtraPayment from Period 0 without an end, or replaces the one the field started with, and goes to `/scenario`. The payoff and interest there are the same as here.
- **AC-29**: The first amounts are shown to the cent. The toggle of AC-22 applies to the charts and total interest. Each chart has "Show as a table" with the first payment, each December and the last payment.

**The Sankey**

- **AC-30**: The sheet of a Debt Node has "Try a change" and "What this debt costs". The sheets of an Expense and an Account Node have "Try a change". It opens the matching form with the item filled in if there is only one. After a Save, the user is on `/scenario`. The Sankey itself doesn't change.

**Data, layout and docs**

- **AC-31**: Every profile and Backup that was valid before is still valid, and means the same. The Dexie version, `package.json` and the lockfile don't change. No request carries user data.
- **AC-32**: At 375px and 320px nothing scrolls sideways, and every link, button and field is at least 44px tall.
- **AC-33**: product.md contains the terms exactly as above, and `docs/decisions/0024-scenario-comparison-model.md` exists with `Status: Proposed`.

## Edge cases

- **EC-1**: Two Changes set the same amount from the same month → refused at Save: "Another change already sets this amount from the same month." Several ExtraPayments on one Debt add up.
- **EC-2**: A new amount of 0 → allowed: the Expense or contribution stops. An ExtraPayment of 0 → "Enter an amount above $0."
- **EC-3**: An ExtraPayment is more than what is still owed → only what is owed is paid, and the rest stays in SpareCash.
- **EC-4**: An ExtraPayment starts after the Debt is paid off in the Scenario, or the Debt has a balance of 0 → the Change stays, with "This debt is paid off by then, so this has no effect."
- **EC-5**: A Change starts after the Horizon → it stays, with "This starts after the end of the comparison." An ExtraPayment can still change a payoff after the Horizon.
- **EC-6**: The last month is before the first one → "The last month must not be before the first month." Months run from the Start month to 599 Periods later. A year outside that → "Choose a month from December 2026 to November 2076."
- **EC-7**: A Debt isn't paid off within 600 Periods (D5) → "Not paid off within 50 years", with the interest of those years. If it is only paid off with the extra payment, the line says that instead of a number of years.
- **EC-8**: A loan at 0% APR (D4) → no interest, and the line about the first payment says the whole payment lowers what is owed. The line about principal and interest is left out.
- **EC-9**: The Debt has a balance of 0 → `/debt/:debtId` says "Nothing is owed on this debt." and shows no field or chart. The Sankey offers no "Try a change" for it, and the extra payment form doesn't list it.
- **EC-10**: `/debt/:debtId` with an unknown id → goes to `/numbers`.
- **EC-11**: The "Extra a month" field is empty → counts as 0. Text that isn't an amount → the usual message, and the last valid figures stay.
- **EC-12**: The Scenario has a monthly extra payment on this Debt and the field is 0 or empty → the button says "Remove from my scenario" and removes that Change.
- **EC-13**: A fixed card payment below the MinimumPayment → the MinimumPayment is paid, as in spec 002. "Minimum only" and "Now" can then be the same.
- **EC-14**: 50 Changes → no buttons to add, and "You've reached the limit of 50 changes." 20 Accounts → no "Add an account".
- **EC-15**: The Changes make no difference by the end → the NetWorthGap shows $0 three times, and Debts say "No change".
- **EC-16**: The NetWorthGap is below 0, or crosses 0 → amounts have a minus sign, and the chart has a line at 0.
- **EC-17**: SpareCash goes to the simulated pot, and the user adds a first `savings` Account with AC-16 → the new Account takes over from the pot. It is all cash too, so the Baseline's Net worth stays the same.
- **EC-18**: The Change of a new Account is removed → the Account stays in "Your numbers" with 0.
- **EC-19**: The user removes an item that a Change applies to, or updates every balance → specs 004 and 006 apply: the Change goes too, or keeps its calendar date.
- **EC-20**: The profile changes in another tab → the last Comparison stays visible with "Updating…". The open form closes if its Change is gone.
- **EC-21**: An amount is too large, the worker fails, the target age has passed, the balances are old, or stored data is invalid → as on the screen of spec 007.
- **EC-22**: Closing a form with unsaved changes → "Discard your changes?", as in spec 006.
- **EC-23**: Item names are plain text everywhere, also in charts and tables.

## Copy and education constraints

No copy uses "will" or "guaranteed", ranks Changes, or tells the user which one to make. Projected amounts are in whole dollars. Amounts of the first month and the MonthlyEffect keep their cents.

| Where                         | Text                                                                                                                                                                                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Heading of `/scenario`        | Try changes                                                                                                                                                                                                                               |
| Under the heading             | See how changes could play out, compared with changing nothing. Your numbers stay as they are.                                                                                                                                            |
| No Changes                    | No changes yet. Add one to see how it could play out.                                                                                                                                                                                     |
| Buttons                       | Pay extra on a debt · Change an expense · Change a contribution · Add an account · Remove all changes                                                                                                                                     |
| Rows                          | $200.00 extra a month, from December 2026 · $5,000.00 extra once, in March 2027 · $450.00 → $300.00 a month, from January 2027                                                                                                            |
| Current amount in a form      | Now $450.00 a month                                                                                                                                                                                                                       |
| Extra payment, hint           | It goes to what you owe, on top of the regular payment. The regular payment stays the same.                                                                                                                                               |
| Start                         | From the start (December 2026) · From a later month                                                                                                                                                                                       |
| End                           | Until the debt is paid off · Until a month                                                                                                                                                                                                |
| Over gross pay, at Save       | That is more than gross pay allows: {$6,050.00} a month before tax from {January 2028}, with a gross pay of {$5,000.00} ({earner}).                                                                                                       |
| Over gross pay, on the screen | From {January 2028}, contributions before tax and benefit premiums add up to {$6,050.00} a month, more than the gross pay of {$5,000.00} ({earner}). Lower or remove a contribution to see the comparison.                                |
| Add an account                | It is also added to Your numbers with a balance of $0.00, so your future without changes stays the same.                                                                                                                                  |
| Add a savings account         | Counted as all cash. You can change that in Your numbers.                                                                                                                                                                                 |
| Remove all changes            | Remove all changes? Your numbers stay as they are.                                                                                                                                                                                        |
| Heading of the Comparison     | Compared with changing nothing                                                                                                                                                                                                            |
| Under it                      | An estimate, not a promise. Both sides use the same 1,000 simulated markets built from US history since 1928. Past returns don't predict future ones, and US markets did better than most.                                                |
| Columns                       | No changes · With changes                                                                                                                                                                                                                 |
| NetWorthGap                   | Difference in net worth, with each simulated market compared with itself                                                                                                                                                                  |
| NetWorthGap, labels           | Pessimistic: 1 in 10 simulations had a lower difference · Median: half lower, half higher · Optimistic: 1 in 10 had a higher one                                                                                                          |
| NetWorthGap, note             | These aren't the differences between the rows above, because the middle market of one side isn't always the middle market of the other.                                                                                                   |
| MonthlyEffect                 | Once every change has started, an estimated $167.00 a month less is left over, in December 2026 dollars. (or "more"; at 0: about the same amount is left over)                                                                            |
| Pre-tax contributions         | $150.00 a month more goes in before tax, and take-home pay falls by an estimated $117.00. (or "less" and "rises")                                                                                                                         |
| Negative SpareCash            | In {March 2027}, more goes out than comes in with these changes. This estimate takes the difference from {account}. (and: This also happens without your changes.)                                                                        |
| Sooner                        | 9 years sooner · 1 year and 7 months sooner · 1 month sooner                                                                                                                                                                              |
| Interest                      | An estimated $47,206 less interest                                                                                                                                                                                                        |
| Only paid off with extra      | Paid off within 50 years only with the extra payment                                                                                                                                                                                      |
| Assumption: ExtraPayments     | Extra payments keep their dollar amount. New expense and contribution amounts rise like the ones they replace.                                                                                                                            |
| Heading of `/debt/:debtId`    | {Home loan}, with "What this debt costs" under it                                                                                                                                                                                         |
| Estimate, on `/debt`          | An estimate, based on the assumptions below.                                                                                                                                                                                              |
| Table rows, on `/debt`        | Paid off in · Estimated total interest                                                                                                                                                                                                    |
| Field                         | Extra a month                                                                                                                                                                                                                             |
| First payment                 | Of the first payment of $1,199.10, an estimated $1,000.00 is interest. (at 0%: The whole first payment of $1,000.00 lowers what you owe.)                                                                                                 |
| Principal over interest       | From June 2045 on, more of each payment goes to what you owe than to interest.                                                                                                                                                            |
| Card, Tip                     | Unpaid interest is added to what you owe, and then costs interest too. At 24% APR, this balance grows like an investment working against you.                                                                                             |
| Loan, Tip                     | Interest is charged on what you still owe. Paying extra lowers that, so more of every later payment goes to what you owe.                                                                                                                 |
| Other ExtraPayments           | Also in your scenario: $5,000.00 extra once, in March 2027                                                                                                                                                                                |
| Buttons                       | Add to my scenario · Update my scenario · Remove from my scenario                                                                                                                                                                         |
| Assumptions of `/debt`        | Interest is added monthly, and the APR stays the same. The minimum payment is that month's interest plus 1% of the balance, at least $25. Prices rise 3% a year. (the second sentence only for a card, the third only in Today's dollars) |
| Today's dollars, on `/debt`   | Loan papers show interest in nominal dollars. Switch to Nominal to compare.                                                                                                                                                               |

Candidate GlossaryTerms for a later spec: amortization, principal, minimum payment, APR.

## Decisions log

- Q: Where is a Scenario edited? → A: On its own screen, and from the Sankey's Node sheets with "Try a change". No Scenario Sankey. (user)
- Q: How is Net worth compared? → A: Both Bands side by side, a Band of the difference per simulated market, and a chart of that difference. (user)
- Q: Where do the debt Insights live? → A: One screen per Debt, live, with "Add to my scenario". (user)
- Q: A later edit makes the Scenario exceed gross pay? → A: The edit is saved, and the Comparison pauses with an explanation. (user)
- Q: Dragging Flows? → A: Out of scope, tap-to-edit only. (user)
- Q: Adding an Account in a Scenario? → A: Stored with 0 in the profile plus a contribution Change. There is no fourth kind of Change. (delegated to Claude, confirmed in the scope summary)
- Confirmed by the user in the scope summary: the gross pay check uses the profile's pre-tax rule, Scenarios that don't fit the budget are marked and not blocked, ExtraPayments stay fixed in Nominal, and the out-of-scope list.
- Chosen by Claude, because the user delegated implementation details, and open to change at review:
  - the Scenario is named "My scenario", and the name isn't shown;
  - the contribution of a new Account starts in the Start month. Its Change can be edited to start later;
  - a new `savings` Account counts as all cash, so that the Baseline can't change (EC-17);
  - the charts and total interest of a Debt follow the app-wide toggle, so Today's dollars come first (ADR 0011), with a line about loan papers;
  - the MonthlyEffect is in the Start month's dollars, so it doesn't depend on the toggle and matches the Sankey's amounts;
  - a Scenario over gross pay isn't invalid data: the check isn't part of `FinancialProfileSchema`, as spec 004, EC-11 already decided;
  - a month and a year field instead of `<input type="month">`, which some desktop browsers don't support;
  - route names, all copy and all messages.
