# Finxo: Product Vision and Scope

Finxo is a personal-finance simulator that runs in the browser as a single-page web app. Users enter their real financial situation and see it as one interactive Sankey diagram. They project it decades forward, then change the diagram until they find a set of decisions that gets them where they want to be.

Read this before feature work. Use the **Glossary** terms exactly, in code and in UI. Architecture decisions live in [`decisions/`](decisions/).

## 1. Problem and vision

Many adults reach their 40s without knowing what a 401(k) is, how much interest their credit card is costing them, or how much of each mortgage payment is just interest. Nobody taught them, and the tools that exist are split in two. Net-worth trackers show where you are today. Calculators (retirement, mortgage, debt payoff) answer one isolated question at a time. Neither shows the whole picture, and neither shows how today's habits compound over decades.

Finxo combines the two:

1. **Paint the full picture today.** Gross pay flows through taxes and pre-tax savings into take-home pay, then into expenses, debts, savings and investments. It is one diagram.
2. **Show the future if nothing changes.** The same picture is projected month by month to a target age.
3. **Let users play.** Users drag, edit and add flows like a simulator and immediately see how the future changes compared with doing nothing.
4. **Teach through what they see.** Charts and in-context explanations make the case. A credit-card balance looks like a _negative investment_ compounding against you. A mortgage shows how much of every payment is interest, from day 1 until payoff.

The goal is that people learn to manage their money and understand **why acting now matters**.

### Who it's for

Finxo has two equal primary personas. Each gets its own onboarding path (see `OnboardingPath`):

|         | **Starting out** (`starting-out`)                                    | **Catching up** (`catching-up`)                                              |
| ------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Who     | Early career, roughly 20–35. First or early job.                     | Mid-career, roughly 35–50. Behind on retirement savings.                     |
| Knows   | Little or no finance vocabulary. Has never invested.                 | Some vocabulary. Unsure whether they are "on track".                         |
| Profile | Simple: a paycheck, rent, maybe a credit-card, student or auto loan. | Richer: mortgage, several accounts and debts, a household.                   |
| Needs   | Plain language and a fast first "aha". Explain every term.           | Depth, and a clear view of how much time is left and what changes help most. |

Both paths lead to the same core experience. All copy assumes the reader may have no jargon knowledge. Depth is revealed progressively.

**Region:** US-only and USD in v1 (US account types, US tax concepts). Formatting goes through `Intl` so localization stays possible.

## 2. Product principles

1. **Show, don't lecture.** Teach with charts and consequences, not paragraphs of advice. "At the minimum payment, you'd pay an estimated $14,200 in interest" beats "pay off your credit card".
2. **The future is the point.** Every view should be one tap away from "and what does this do over time?".
3. **Private by default.** Financial data never leaves the device. No account, no server, no tracking.
4. **Estimates, never promises.** Every projection is labeled as an estimate and its assumptions are visible. Market returns are shown as ranges. Copy never says "will" or "guaranteed".
5. **Education, not advice.** We explain how things work and show consequences. We never recommend specific securities or funds.
6. **Value before effort.** Show a first Sankey within minutes from rough numbers, then let users refine.
7. **One picture, many lenses.** The Sankey, the projections and the Insights are views of the same FinancialProfile, not separate calculators.
8. **Mobile first.** Every screen is designed at 375px wide first. Touch targets are at least 44px.

## 3. Glossary

These names are used in code (schemas, engine, components) and, where user-facing, in the UI. If you need a new concept, add it here first.

**Money and time**

- **Cents**: integer money amount (branded type). All stored and simulated money is Cents. See ADR 0004.
- **Basis points (bps)**: integer rate. 1% = 100 bps. Used for APRs, returns, inflation and tax rates in schemas.
- **Period**: one simulated month, indexed from the start month. The engine's unit of time.
- **Start month**: the calendar month (YYYY-MM) that the FinancialProfile's balances are from. Period 0 is this month, so a saved Change always points to the same date. It moves forward only when the user updates every balance at once.
- **Horizon**: how many Periods a Projection covers. It runs to the end of the calendar year in which the user reaches the target age (default 67), capped at 50 years.
- **Today's dollars** (real): future amounts adjusted for inflation into present purchasing power. This is the default view.
- **Nominal**: future amounts as actual future dollars. Available as a toggle.

**The profile**

- **FinancialProfile**: the user's current financial situation: Start month, birth year, Earners, OtherIncomes, Expenses, Debts, Accounts, Assets and Assumptions, stored together with the user's Scenarios. It is the single input to everything else. Nodes and Flows are derived from it, not stored.
- **Node**: one box in the Sankey. Every Node has a `NodeKind`:
  - `income`: money coming in (gross salary, side income).
  - `tax`: estimated federal income tax, FICA, state tax.
  - `pool`: a derived hub that aggregates money, such as **Take-home pay**. The user does not enter pools directly.
  - `expense`: money spent (housing, groceries, subscriptions, benefit premiums).
  - `debt`: a loan or credit balance that receives payments (see Debt).
  - `account`: a savings or investment account that receives contributions (see Account).
  - `asset`: something owned that has a market value (see Asset). It has no monthly Flow, so a FlowGraph doesn't contain it.
  - `unallocated`: see Unallocated.
  - `shortfall`: see Shortfall.
- **Flow**: a recurring monthly movement of money from one Node to another (source, target, amount in Cents per month). It is rendered as a Sankey link. A Debt's Flow is its full regular payment for the month, not only the MinimumPayment.
- **FlowGraph**: every Node and Flow of one month, derived from the FinancialProfile. In v1 it covers Period 0, without a Scenario's Changes. It always balances: Take-home pay sends out exactly what it receives.
- **Unallocated**: the part of Take-home pay that isn't going to any Expense, Debt or Account in the FinancialProfile.
- **Shortfall**: the monthly amount by which outflows are more than Take-home pay. It is shown as money flowing in, because it has to come from somewhere, such as savings or new debt.
- **OtherIncome**: monthly income that isn't an Earner's pay, such as side income or child support, entered after tax. It flows straight into Take-home pay.
- **Expense**: money spent every month, with a name, a monthly amount and an ExpenseCategory. Benefit premiums taken from gross pay belong to the Earner instead.
- **ExpenseCategory**: the kind of an Expense: `housing`, `utilities`, `groceries`, `dining`, `transportation`, `healthcare`, `insurance`, `childcare`, `subscriptions` or `other`.
- **Debt**: a balance owed, with an APR, in one of two forms:
  - `revolving`: credit-card-style. Interest compounds on the unpaid balance, and there is a minimum payment.
  - `amortized`: fixed-term loan (mortgage, auto, student). Each payment splits into principal and interest. Extra payments go to principal.
- **LoanType**: the kind of an `amortized` Debt: `mortgage`, `auto` or `student`. In v1 it is a label: the math is the same for all three.
- **MinimumPayment**: the smallest monthly payment a `revolving` Debt allows: that Period's interest plus 1% of the balance, at least $25, or the whole balance plus interest if that is less.
- **Account**: savings or investment account with a balance, contributions, a tax treatment (e.g. pre-tax 401(k), Roth, HSA, taxable brokerage, cash savings) and an **allocation** across asset classes (stocks / bonds / cash). It may have an **EmployerMatch**.
- **AccountType**: the kind of an Account: `401k`, `roth-401k`, `ira`, `roth-ira`, `hsa`, `brokerage` or `savings`. In v1 it is a label for the tax treatment: growth math is the same for all of them.
- **EmployerMatch**: a rule of 1 to 3 tiers for how much an employer adds to an Account. Each tier matches a percentage of the contributions that fall within a slice of pay, for example "50% of contributions up to 6% of pay", or "100% of the first 3% of pay, then 50% of the next 2%". It is shown as an extra inflow.
- **ContributionGrowth**: the yearly rate at which contributions, and the pay an EmployerMatch is based on, rise in a Projection. By default it equals the inflation Assumption, so contributions keep their purchasing power. Take-home pay in a Projection rises at the same rate, so taxes stay the same share of pay.
- **Asset**: something owned, such as a home or car, recorded at its current **market value** (not its purchase price: a car loses a large share of its value when it leaves the dealership). It may be linked to the Debt that financed it. In a Projection its value stays flat in Today's dollars.
- **Equity**: Asset market value minus the remaining balance of its linked Debt. It is the part the user actually owns.
- **Net worth**: Accounts + Assets − Debts. In a Projection, an UncoveredShortfall is subtracted too.
- **Assumptions**: the visible inputs behind every estimate: inflation, ContributionGrowth, the SpareCashAccount, the return dataset and its range, tax estimate parameters, target age.
- **Backup**: a JSON file with a copy of the FinancialProfile, its version and its export date. It is created and read entirely on the device.
- **Restore**: replacing the FinancialProfile on this device with the one in a Backup, after the user confirms it. The replaced one is not kept.

**Taxes**

- **FilingStatus**: the federal filing status the tax estimate uses: `single`, `married-filing-jointly`, `married-filing-separately` or `head-of-household`. A surviving spouse uses `married-filing-jointly`.
- **Earner**: one person in the household who earns wages, with their monthly gross pay and PreTaxDeductions. `married-filing-jointly` has one or two Earners. Every other FilingStatus has exactly one.
- **PreTaxDeduction**: money taken out of an Earner's gross pay before income tax. It comes in two kinds: `retirement` (traditional 401(k)/403(b) deferrals; lowers federal and state income tax but not FICA) and `cafeteria` (Section 125: payroll HSA contributions and pre-tax benefit premiums; lowers federal income tax, FICA and state tax). In the FinancialProfile, 401(k) and payroll HSA contributions are entered once, on the Account, and the PreTaxDeductions are derived from them.
- **TaxEstimate**: the engine's estimated monthly taxes for one tax year: federal income tax, Social Security, Medicare and state tax, each marked as an estimate or a TaxOverride, plus the resulting Take-home pay.
- **TaxOverride**: a monthly amount the user enters for one tax component (for example from a pay stub). It replaces that component's estimate.

**Simulation**

- **Baseline**: the FinancialProfile projected forward with no changes. It answers "what happens if nothing changes".
- **Change**: one user edit applied from a given Period. In v1 there are three kinds: `extra-payment` (an ExtraPayment on a Debt), `expense-amount` (a new monthly amount for an Expense) and `contribution-amount` (a new monthly contribution for an Account). Examples: "+$200/month extra on the mortgage", "cut dining out by $150/month", "raise the 401(k) contribution to $650/month". A new amount is in the Start month's dollars and rises over time like the amount it replaces. An ExtraPayment stays fixed in Nominal. A new Account in a Scenario is an Account with a balance and contribution of 0 in the FinancialProfile, plus a `contribution-amount` Change.
- **ExtraPayment**: a Change that adds money to a Debt's principal on top of its regular payment, either `recurring` (an amount every month from one Period, optionally until another) or a one-time `lump-sum`. The regular payment stays the same, so the Debt is paid off sooner.
- **Scenario**: a named set of Changes applied on top of the Baseline.
- **Projection**: the month-by-month result of simulating the Baseline or a Scenario: balances, Equity, Net worth, cumulative interest paid and contributions, as Bands wherever market returns are involved.
- **SpareCash**: what is left of Take-home pay in one Period of a Projection after every Expense, Debt payment and contribution. In Period 0 it equals Unallocated minus Shortfall. When a Debt is paid off, its payment becomes part of it. It can be negative.
- **SpareCashAccount**: the Account that receives SpareCash, and that covers it when it is negative. The user picks a `savings` or `brokerage` Account. By default it is the first `savings` Account. Without one, a Projection uses a simulated cash savings pot that starts at 0.
- **UncoveredShortfall**: what negative SpareCash still needs once the SpareCashAccount is empty. It adds up without interest and lowers Net worth. Later SpareCash pays it back first.
- **DebtSchedule**: the month-by-month result of paying one Debt: for each Period the interest, the principal paid (scheduled and extra), the payment and the remaining balance, plus total interest, total paid and the number of Periods to payoff.
- **Band**: an estimate range from historical return sequences: pessimistic / median / optimistic (10th / 50th / 90th percentile). Market-dependent results are always shown as a Band, never as one number.
- **HistoricalReturns**: the bundled dataset of yearly US returns for stocks, bonds and cash, plus consumer prices (CPI-U), 1928–2025.
- **MarketPath**: one simulated market history: a 50-year sequence of HistoricalReturns years, sampled in blocks of consecutive years. In one run, every Account follows the same MarketPath.
- **GrowthProjection**: the month-by-month result of growing a set of Accounts: for each Period, a Band of balances per Account and for the total, plus cumulative contributions and EmployerMatch, in Today's dollars and Nominal.
- **Comparison**: the difference between a Scenario's Projection and the Baseline's, both simulated in the same MarketPaths (e.g. "interest saved", "debt-free 6 years sooner", the NetWorthGap at target age).
- **NetWorthGap**: in a Comparison, the Scenario's Net worth minus the Baseline's in the same MarketPath, as a Band over all MarketPaths. It isn't the difference between the two Net worth Bands.
- **MonthlyEffect**: how much a Scenario changes what is left over each month once every Change has started, in the Start month's dollars. One-time ExtraPayments don't count.
- **DebtInsight**: the DebtSchedules of one Debt next to each other: its regular payment, the same with ExtraPayments and, for a `revolving` Debt, the MinimumPayment only.

**Education**

- **Tip**: a short contextual explanation attached to a Node, a Flow or a condition. Example, on a credit-card flow: "This balance grows at 24% APR, like an investment working against you."
- **GlossaryTerm**: a plain-language definition of a financial term (401(k), APR, amortization, equity…), available on tap wherever the term appears.
- **Insight**: a chart whose purpose is to teach by showing a consequence. Examples: principal vs interest in every payment until payoff, total interest at the minimum payment versus with extra payments, equity growth over time.
- **OnboardingPath**: `starting-out` or `catching-up`. It shapes onboarding questions and tone, not the underlying model.

## 4. Key user journeys

1. **Onboard (minutes, not an hour).** Pick an OnboardingPath, then answer a few guided questions with rough numbers: birth year, gross income, housing, major debts, retirement savings. Finxo builds a first FinancialProfile.
2. **See today.** The Sankey shows gross pay, then taxes and pre-tax savings (traditional 401(k), HSA, benefit premiums), then take-home pay, then expenses, debt payments, savings and investments. Tapping any Node lets the user refine it (exact APR, line items, balances) and shows its Tips.
3. **See the future if nothing changes.** The Baseline Projection runs to the target age: Net worth, Equity, debt payoff dates, total interest paid and account Bands. It is in today's dollars, with assumptions visible.
4. **Play.** The user changes Flows in a Scenario: pay more on a debt, raise a contribution, cut an expense, add an account. Insights update live (e.g. drag the mortgage payment up and watch the interest portion shrink and the payoff date move).
5. **Compare.** Scenario vs Baseline, side by side: what changes, by how much, and when.
6. **Learn along the way.** Tips, GlossaryTerms and Insights appear where they are relevant rather than in a separate course.
7. **Keep it safe.** The user exports a backup file and can restore it on the same or another device.

## 5. Feature areas

Tags: **MVP** = v1 · **Later** = planned after v1 · **Maybe** = not committed.

### Onboarding

- **MVP**: two OnboardingPaths, quick start with rough numbers, refine later by tapping Nodes.
- **Maybe**: start from a sample persona template.

### Today's Sankey

- **MVP**: interactive Sankey from gross pay to every destination. Tap to inspect and edit Nodes and Flows.
- **MVP**: US tax estimate (federal brackets + FICA + a flat state % entered by the user), which the user can override. Labeled as an estimate, not tax preparation. See ADR 0013.

### Debts

- **MVP**: revolving credit-card debt shown as negative compounding. Insight: total interest and time to payoff at the minimum payment versus higher payments.
- **MVP**: amortized loans (mortgage, auto, student) with extra-payment Changes. Insight: principal vs interest in every payment from day 1 to payoff, updating live as the payment amount changes.

### Accounts and investments

- **MVP**: 401(k), IRA, Roth, HSA, brokerage and savings, with balances, regular contributions, allocation and EmployerMatch.
- **MVP**: growth projected as Bands from historical returns by asset class. See ADRs 0011 and 0012.
- **Maybe**: more asset classes (international, small cap, REITs).

### Assets, equity and net worth

- **MVP**: Assets at market value, linked to their Debt. Equity is always shown, including how fast it grows and how much interest is saved when payments go up. Net worth over time.

### Projections and scenarios

- **MVP**: Baseline Projection to the target age. Today's dollars by default, with a nominal toggle. Assumptions visible and editable.
- **MVP**: one Scenario with Changes, compared with the Baseline.
- **Later**: multiple saved Scenarios. Goals (e.g. "Net worth X by 60").

### Education

- **MVP**: Tips, Glossary, Insights.
- **Later**: lesson library (MDX in `src/content/`). Habit score or checklist.

### Data and platform

- **MVP**: local-only storage in IndexedDB, JSON export/import backup, a standard single-page web app with no backend. See ADRs 0002 and 0003.
- **Later**: bank-account linking (e.g. Plaid) and cross-device sync. Each needs its own ADR.
- **Later**: freemium model (paid tier details are open).
- **Maybe**: support for other countries and currencies.

## 6. Non-goals for v1

- No backend, user accounts, login or cloud storage.
- No bank linking, transaction import or automatic categorization.
- No per-ticker or per-fund portfolio tracking. No live market data.
- No tax filing or tax optimization advice. Taxes are a labeled estimate.
- No recommendations of specific securities, funds or financial products.
- No non-US tax rules, account types or currencies.
- No network request carrying user data. No analytics or third-party SDKs.

## 7. Open questions

- ~~**Asset value over time:** should v1 model depreciation (cars) and appreciation (homes), or hold Asset values flat in today's dollars?~~ Resolved by ADR 0023 (flat in Today's dollars in v1).
- **Freemium:** which features are paid, and when? Are affiliate or partner offers ever allowed, given the non-advisory positioning (ADR 0009)? Before Finxo charges for anything, ask Aswath Damodaran for written confirmation that a paid product may bundle his return data: his published terms are informal (`src/data/SOURCES.md`).
- ~~**Return dataset licensing:** confirm the licensing and attribution terms of the chosen historical dataset before bundling it (ADR 0012).~~ Resolved by ADR 0019 (Damodaran returns and BLS CPI-U, with sources and usage terms in `src/data/SOURCES.md`).
- ~~**Tax tables:** which tax year's brackets ship in v1, and what is the policy for yearly updates (ADR 0013)?~~ Resolved by ADR 0017 (2026 tables, yearly update via a new spec).
- ~~**Social Security:** should retirement projections include an estimated Social Security benefit?~~ Resolved by ADR 0023 (left out of v1 and listed in the Assumptions).
