# 007. Baseline Projection

- Status: Approved
- Date: 2026-12-27
- Product area: Projections and scenarios · MVP (also Assets, equity and net worth, and the Debts payoff figures)
- OnboardingPath: both

## What

Users see where their FinancialProfile leads if nothing changes, month by month until the year they reach their target age.

- **An engine** that combines Debts, Accounts, Assets and the monthly cash left over into one Baseline Projection: Net worth, Equity, payoff dates and interest.
- **A Web Worker** that runs it over 1,000 simulated market histories, so the screen never freezes.
- **"Your future if nothing changes"**, a new screen with a Net worth Band, the payoff of every Debt, Equity growth and a Band per Account, in Today's dollars or Nominal.
- **Editable Assumptions**: birth year, target age, inflation, ContributionGrowth and the SpareCashAccount.

## Why

- Journey 3, _See the future if nothing changes_, is the second half of the product's promise. Today Finxo only shows one month.
- Principle 2, _The future is the point_: every view should be one tap away from "and what does this do over time?".
- Principle 4, _Estimates, never promises_: Net worth is a Band, and everything it assumes is on the same screen.
- Principle 7, _One picture, many lenses_: Period 0 of the Projection is exactly the month that the Sankey shows.
- Scenarios and Comparison need a Baseline to compare with.

## Glossary

- Uses: FinancialProfile, Baseline, Projection, Band, Horizon, Period, Start month, Today's dollars, Nominal, Net worth, Equity, Asset, Debt, DebtSchedule, Account, AccountType, EmployerMatch, Expense, OtherIncome, Take-home pay, Unallocated, Shortfall, FlowGraph, ContributionGrowth, GrowthProjection, MarketPath, HistoricalReturns, Assumptions, TaxEstimate, TaxOverride, Backup, Cents, Basis points.
- New terms (added to product.md by Task 1):
  - **SpareCash**: what is left of Take-home pay in one Period of a Projection after every Expense, Debt payment and contribution. In Period 0 it equals Unallocated minus Shortfall. When a Debt is paid off, its payment becomes part of it. It can be negative.
  - **SpareCashAccount**: the Account that receives SpareCash, and that covers it when it is negative. The user picks a `savings` or `brokerage` Account. By default it is the first `savings` Account. Without one, a Projection uses a simulated cash savings pot that starts at 0.
  - **UncoveredShortfall**: what negative SpareCash still needs once the SpareCashAccount is empty. It adds up without interest and lowers Net worth. Later SpareCash pays it back first.
- Changed terms (Task 1):
  - **Horizon**: how many Periods a Projection covers. It runs to the end of the calendar year in which the user reaches the target age (default 67), capped at 50 years.
  - **ContributionGrowth**: add this sentence: "Take-home pay in a Projection rises at the same rate, so taxes stay the same share of pay."
  - **Asset**: add this sentence: "In a Projection its value stays flat in Today's dollars."
  - **Net worth**: Accounts + Assets − Debts. In a Projection, an UncoveredShortfall is subtracted too.
  - **Assumptions**: the visible inputs behind every estimate: inflation, ContributionGrowth, the SpareCashAccount, the return dataset and its range, tax estimate parameters, target age.

## Scope

### In scope

- `src/engine/scenario/`: the Baseline Projection and its parts. `src/engine/growth/`: money that flows into or out of one Account each Period.
- `src/schemas/projection.ts`, and one optional field, `spareCashAccountId`, in the Assumptions.
- A Comlink worker with a fixed seed.
- Route `/projection`, with links from the Sankey and "Your numbers".
- A form for birth year and target age when the birth year is missing, and the Assumptions sheet.
- Removing the SpareCashAccount: the profile stays valid, and the confirmation says what happens.
- Docs: the Glossary, two resolved open questions in product.md §7, and draft ADR 0023 (Proposed).

### Out of scope

- Scenarios, Changes and Comparison. A Scenario stored in the profile doesn't affect this screen.
- The time after the target age: withdrawals, drawdown and retirement income.
- Social Security. The Assumptions say so.
- Asset values that rise or fall in Today's dollars (homes, cars).
- Fund fees, taxes on growth, IRS contribution limits, and interest on an UncoveredShortfall.
- Recalculating taxes for later years.
- Insights: principal vs interest per payment, minimum vs higher payments, interest saved.
- The fast median path on the main thread for dragging (ADR 0011).
- Editing the number of runs or the block length. They are shown.
- Birth year in quick start. The FilingStatus, state tax and TaxOverrides keep their form on the Sankey.
- A Dexie migration, new dependencies and config changes.

## Acceptance criteria

Amounts are Cents, rates are bps, and Bands are written p10 / p50 / p90. P1–P5 and the Horizon cases are golden cases in plan.md, computed by an independent script. `sampleProfile` is the test profile of spec 004, and `starterProfile` that of spec 006.

**Horizon**

- **AC-1**: The Horizon ends in December of the year birth year + target age, and is at most 600:

  | Start month | Birth year | Target age | Horizon | Last month |
  | ----------- | ---------- | ---------- | ------- | ---------- |
  | 2026-12     | 1986       | 67         | 325     | 2053-12    |
  | 2026-01     | 1986       | 67         | 336     | 2053-12    |
  | 2026-12     | 1959       | 67         | 1       | 2026-12    |
  | 2026-12     | 2008       | 67         | 589     | 2075-12    |
  | 2026-12     | 2009       | 67         | 600     | 2076-11    |
  | 2026-12     | 1958       | 67         | none    | none       |

**SpareCash**

- **AC-2**: For every valid profile, SpareCash in Period 0 equals the FlowGraph's Unallocated minus its Shortfall. For `sampleProfile` it is 323,403, and for `starterProfile` 269,867.
- **AC-3** (P1, P5): In Period p, Take-home pay from Earners and contributions rise with ContributionGrowth. OtherIncomes and Expenses rise with inflation. Debt payments are those of the DebtSchedule, fixed in Nominal. For `sampleProfile`, SpareCash is 338,856 in Period 12 and 898,136 in Period 324.
- **AC-4** (P3): When a Debt is paid off, its payment becomes SpareCash from the next Period on. A 0% loan of 1,200,000 over 12 months: SpareCash is 169,867 through Period 11 and 269,867 in Period 12. The savings Account goes from 500,000 to 2,538,404 in Period 11 and 2,808,271 in Period 12.
- **AC-5** (P1, P2, P3): SpareCash goes to the Account in `spareCashAccountId`. Without a choice, it goes to the first `savings` Account, else to the simulated cash savings pot, which is 100% cash. P2 (no Accounts, 0% returns, no inflation): 269,867 a month for 325 Periods gives 87,706,775.

**Shortfall**

- **AC-6** (P4): Negative SpareCash is taken from the SpareCashAccount at the end of the Period, after its growth. When the Account is empty, the rest becomes UncoveredShortfall, which doesn't grow and lowers Net worth. Later SpareCash pays it back before the Account grows again. With SpareCash of −30,083 and 200,000 in savings:

  | Period | Account | UncoveredShortfall | Net worth |
  | ------ | ------- | ------------------ | --------- |
  | 5      | 19,502  | 0                  | −580,498  |
  | 6      | 0       | 10,581             | −510,581  |
  | 11     | 0       | 160,996            | −160,996  |
  | 14     | 48,755  | 0                  | 48,755    |

- **AC-7** (P5): UncoveredShortfall is tracked per MarketPath, so it has a Band. In P5, Period 34, the brokerage Account is 0 / 0 / 4,572, the UncoveredShortfall 0 / 4,657 / 21,740, and Net worth 13,895,857 / 13,986,513 / 14,145,675, in Nominal.

**Net worth, Assets and Equity**

- **AC-8** (P1): In each MarketPath, Net worth = Accounts + Assets − Debts − UncoveredShortfall, and the Band is taken over those sums. `sampleProfile` starts at 17,100,000. At Period 324 it is 195,651,361 / 249,429,195 / 340,271,578 in Today's dollars and 435,670,054 / 555,420,776 / 757,705,624 in Nominal.
- **AC-9** (P1): Asset values stay flat in Today's dollars: 34,300,000 in every Period. In Nominal they rise with inflation: 76,378,118 at Period 324.
- **AC-10** (P1): Every Asset with a linked Debt has an Equity series: its value minus the remaining balance. The home of `sampleProfile` starts at 12,500,000 and reaches 30,774,877 in Today's dollars and 68,528,489 in Nominal at Period 324. Equity is one number, not a Band, because no market returns are involved.

**Debts**

- **AC-11** (P1): Every Debt has its payoff month and its total interest until payoff, also when that is after the Horizon. For `sampleProfile`:

  | Debt        | Payoff        | Interest, Today's dollars | Interest, Nominal |
  | ----------- | ------------- | ------------------------- | ----------------- |
  | Home loan   | November 2056 | 16,949,776                | 23,167,704        |
  | Credit card | May 2046      | 749,915                   | 888,694           |

- **AC-12** (P1): The interest paid on all Debts by the end of the Horizon is 17,544,851 in Today's dollars and 23,700,892 in Nominal. Interest in Today's dollars is deflated Period by Period, then added.

**Determinism and earlier results**

- **AC-13**: The same profile gives the same Projection on every device. A shorter Horizon gives the first rows of a longer one. Every Account except the SpareCashAccount has the same Bands as in `simulateGrowth`.
- **AC-14**: `simulateGrowth` and its golden cases G1–G11 don't change.

**Worker**

- **AC-15**: The Projection runs in a Web Worker, which parses its input with Zod. A new request, or leaving the screen, stops the one that is running, so an old result never replaces a newer one.

**The screen**

- **AC-16**: The Sankey and "Your numbers" have a "See your future" link to `/projection`, which links back to both. Without a profile, `/projection` goes to `/start`.
- **AC-17**: Without a birth year, the screen shows only a form with birth year (empty) and target age (67). Saving it stores both and shows the Projection.
- **AC-18**: The first section shows Net worth today, the Band at the end of the Horizon with its three labels, and a chart from today to the end with the Band as an area and the median as a line. For `sampleProfile` it says "By the end of 2053, the year you turn 67" and $1,956,514 / $2,494,292 / $3,402,716.
- **AC-19**: Under the chart, the parts at the end of the Horizon are listed: Accounts (Band), Assets, Debts and, if its p90 is above 0, the UncoveredShortfall (Band).
- **AC-20**: The Debts section lists each Debt with its payoff month and total interest, then when all Debts are paid off, and the interest paid by the end of the Horizon.
- **AC-21**: The Equity section shows, per Asset with a linked Debt, Equity today, Equity at the end, and a line chart. The Accounts section shows the Band of each Account at the end, including the simulated pot if it was used.
- **AC-22**: A toggle switches between "Today's dollars" (default) and "Nominal". It changes every amount on the screen at once, without a new simulation, and applies for the session.
- **AC-23**: Charts have one point for today, one for each December and one for the last Period: 29 points for `sampleProfile`. Each chart has a "Show as a table" control with the same points, for screen readers and exact amounts.
- **AC-24**: When SpareCash in Period 0 is positive, a line names the amount and where it goes, and links to "Your numbers" (see Copy). When it is negative, the lines about the Shortfall appear instead.

**Assumptions**

- **AC-25**: The screen lists every Assumption, and "Change" opens a sheet with birth year, target age, inflation, ContributionGrowth ("Same as inflation" or a percentage) and the SpareCashAccount. Saving writes only what the user changed, in one `profileRepository.update()`, and the Projection runs again.
- **AC-26**: The SpareCashAccount field offers "Automatic", naming where that leads, and every `savings` and `brokerage` Account. "Automatic" stores no field.
- **AC-27**: Removing the SpareCashAccount also removes `spareCashAccountId`, and the confirmation says so. The removal is never refused.

**Data, layout and docs**

- **AC-28**: Every profile and Backup that was valid before is still valid, and means the same. The Dexie version, `package.json` and the lockfile don't change. No request carries user data.
- **AC-29**: At 375px and 320px nothing scrolls sideways, and every link, button and field is at least 44px tall.
- **AC-30**: product.md contains the terms exactly as above and the two resolved open questions, and `docs/decisions/0023-baseline-projection-model.md` exists with `Status: Proposed`.

## Edge cases

- **EC-1**: The target age is in an earlier year than the Start month (stored in a Backup, or after updating balances) → "You've reached your target age of 67. Choose a later one to see a projection.", with a button that opens the Assumptions. In the forms, such a pair is refused next to the target age: "Choose an age you haven't reached yet."
- **EC-2**: Horizon 1 → two points: today and this December. Horizon capped at 600 → "By November 2076. Finxo projects at most 50 years."
- **EC-3**: No Debts, or no Asset with a linked Debt → that section is left out. No Accounts → only the simulated pot.
- **EC-4**: A Debt with balance 0 → "Paid off", with no interest. It doesn't count for the month in which all Debts are paid off.
- **EC-5**: A Debt that isn't paid off within 600 Periods → "Not paid off within 50 years", with the interest of those 50 years. No month is then given for all Debts.
- **EC-6**: More is owed than the Asset is worth → negative Equity, shown as such in number and chart.
- **EC-7**: Net worth below 0 → negative values in the Band, the chart and the table.
- **EC-8**: SpareCash of exactly 0 in Period 0 → none of the lines of AC-24.
- **EC-9**: Take-home pay below 0 (high TaxOverrides) → it scales like any other amount, and SpareCash is negative.
- **EC-10**: The chosen SpareCashAccount changes to a type that isn't `savings` or `brokerage` → the default applies, as if nothing was chosen. The choice counts again if the type changes back.
- **EC-11**: `spareCashAccountId` points to an Account that doesn't exist (an edited Backup) → the profile is invalid: "Spare cash goes to an account that does not exist."
- **EC-12**: 20 Accounts, none of them `savings`, and nothing chosen → the pot is simulated as well.
- **EC-13**: An amount leaves the safe-integer range → "That amount is too large to estimate.", with a link to "Your numbers".
- **EC-14**: The worker can't start or crashes → "Could not estimate. Please try again.", with a "Try again" button.
- **EC-15**: The profile changes while a Projection is shown, also in another tab → the old one stays visible with "Updating…" until the new one is ready. Names and amounts always come from the same profile.
- **EC-16**: Inflation "0" and "20" are accepted. "", "-1", "20.01", "2.555" and "abc" → "Enter a percentage from 0 to 20, like 3." ContributionGrowth has the same rule.
- **EC-17**: Birth year "" , "86", "1899", "abc" or a year after the Start month → "Enter a year from 1900 to 2026, like 1986." Target age "", "17", "101" or "66.5" → "Enter an age from 18 to 100."
- **EC-18**: The balances are from an earlier month → the "Update balances" line of spec 006 appears here too. The Projection starts at the Start month.
- **EC-19**: Loading the profile, or the first simulation → "Loading…", then "Estimating…". Stored data that fails validation → the message of spec 005, EC-9.
- **EC-20**: Closing the Assumptions sheet with unsaved changes → "Discard your changes?", as in spec 006.
- **EC-21**: Item names are plain text everywhere, also in charts and tables.

## Copy and education constraints

No copy uses "will" or "guaranteed", calls a percentile a chance of success, or tells the user where to put their money. Projected amounts are shown in whole dollars, because cents would suggest a precision that isn't there. SpareCash in Period 0 keeps its cents, so it matches the Sankey.

| Where                       | Text                                                                                                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Heading                     | Your future if nothing changes                                                                                                                                                    |
| Under the heading           | An estimate, not a promise. It is based on 1,000 simulated markets built from US history since 1928. Past returns don't predict future ones, and US markets did better than most. |
| Band labels                 | Pessimistic: 1 in 10 simulations ended lower · Median: half ended lower, half higher · Optimistic: 1 in 10 ended higher                                                           |
| Today's dollars             | What the money could buy today.                                                                                                                                                   |
| Nominal                     | The actual dollar amounts in that year, when prices could be higher.                                                                                                              |
| SpareCash above 0           | This assumes the $2,698.67 a month you haven't assigned is saved in {account}. If you spend it, add it as an expense.                                                             |
| The simulated pot           | Cash savings (simulated)                                                                                                                                                          |
| SpareCash below 0           | An estimated $300.83 a month more goes out than comes in. This projection takes it from {account}.                                                                                |
| UncoveredShortfall, median  | In this simulation, {account} is empty by {month}. What is missing after that counts as money owed and lowers your net worth. Real borrowing would also cost interest.            |
| UncoveredShortfall, p90     | In weaker markets, {account} could be empty by {month}. (then as above)                                                                                                           |
| Payoff                      | Paid off in November 2056 · Estimated interest until then: $169,498                                                                                                               |
| Payoff after the Horizon    | That is after the year you turn 67.                                                                                                                                               |
| Interest in Today's dollars | Loan papers show interest in nominal dollars. Switch to Nominal to compare.                                                                                                       |
| All Debts                   | All debts paid off in November 2056                                                                                                                                               |
| Equity                      | The part of {asset} you own: its value minus what you still owe.                                                                                                                  |
| Assumption: Horizon         | Until the end of 2053, the year you turn 67                                                                                                                                       |
| Assumption: inflation       | Prices rise 3% a year                                                                                                                                                             |
| Assumption: growth of pay   | Pay and contributions rise 3% a year, the same as inflation                                                                                                                       |
| Assumption: taxes           | Taxes stay the same share of pay as today (2026 rules). If pay grows faster than inflation, real taxes could be higher.                                                           |
| Assumption: expenses        | Expenses and other income rise with inflation. Debt payments don't.                                                                                                               |
| Assumption: SpareCash       | Spare cash, and payments freed up when a debt is paid off, go to {account}                                                                                                        |
| Assumption: Assets          | Homes, cars and other assets keep today's value after inflation. Real values can rise, and cars usually lose value.                                                               |
| Assumption: Social Security | Social Security is left out. Any benefit would come on top of this estimate.                                                                                                      |
| Assumption: not included    | Fund fees, taxes on growth and withdrawals, and yearly IRS limits are left out.                                                                                                   |
| Assumption: simulation      | 1,000 simulated markets, built from blocks of 5 years in a row                                                                                                                    |
| Form without a birth year   | When were you born? Finxo projects until the year you reach your target age.                                                                                                      |
| Target age                  | For example the age at which you'd like to stop working.                                                                                                                          |
| Spare cash field            | Where should money left over each month go? Only savings and brokerage accounts can be chosen, because others have yearly limits.                                                 |
| Removing that Account       | Spare cash in your projection then goes to {next}.                                                                                                                                |

Data sources, near the Assumptions: "Returns: Aswath Damodaran, NYU Stern. Prices: U.S. Bureau of Labor Statistics, CPI-U." This is text without a link, so nothing is requested from another site.

Candidate GlossaryTerms for a later spec: net worth, equity, percentile, inflation, nominal.

## Decisions log

- Q: Where do Unallocated money and freed-up Debt payments go? → A: To an Account the user selects, cash savings by default. (user)
- Q: Asset values over time? → A: Flat in Today's dollars in v1. (user)
- Q: Social Security? → A: Left out of v1 and noted in the Assumptions. (user)
- Q: What does the Baseline do with a Shortfall? → A: Take it from the SpareCashAccount. Once that is empty, add it up as an interest-free UncoveredShortfall that lowers Net worth. (user)
- Q: Which Accounts can receive SpareCash? → A: `savings` and `brokerage`. (user)
- Q: A rough profile with a large Unallocated amount? → A: Save it, and say so clearly above the chart. (user)
- Q: How is the choice stored? → A: An optional field without a migration. (user)
- Q: The birth year is missing? → A: The screen asks for it first. (user)
- Q: Taxes over the years? → A: The same share of pay. (user)
- Confirmed by the user in the scope summary: the screen's sections, the toggle applying to every amount including interest, which Assumptions can be edited, payoffs after the target age, table versions of the charts, and the out-of-scope list.
- Chosen by Claude, because the user delegated implementation details, and open to change at review:
  - the Horizon ends in December of the target year, because only the birth year is known;
  - OtherIncomes rise with inflation, not with ContributionGrowth;
  - total interest runs until payoff, and the 50-year cap applies to payoffs as well;
  - one fixed seed (1) for everyone, so a profile always gives the same picture;
  - yearly points in the charts, and whole dollars for projected amounts;
  - a chosen Account that changes to another type falls back to the default (EC-10) instead of blocking the edit;
  - the route name, all copy and all messages.
