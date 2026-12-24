# 003. Growth engine: Accounts, EmployerMatch and historical return Bands

- Status: Approved
- Date: 2026-12-23
- Product area: Accounts and investments · MVP
- OnboardingPath: both

## What

A pure engine module, `src/engine/growth/`, and the bundled US return dataset it runs on. Given a user's **Accounts**, it simulates many possible market histories and returns a **GrowthProjection**: for every Period, a pessimistic / median / optimistic **Band** (p10 / p50 / p90) for each Account and for all Accounts together.

- **Growth:** each run follows a MarketPath, a 50-year sequence of real calendar years sampled in 5-year blocks from 1928–2025 (ADRs 0011 and 0012). An Account's return is the allocation-weighted average of stocks, bonds and cash.
- **Contributions:** a monthly amount that rises with ContributionGrowth, plus an **EmployerMatch** of 1 to 3 tiers.
- **Views:** every result comes in **Today's dollars** (the default view) and in **Nominal**, so a UI toggle needs no new simulation.

This spec covers the engine, its Zod schemas and the dataset only. It adds no UI, worker, persistence or FinancialProfile fields.

## Why

- product.md §5 Accounts and investments (MVP) asks for balances, regular contributions, allocation and EmployerMatch, with "growth projected as Bands from historical returns by asset class".
- Principle 2, _The future is the point_: retirement savings are where decades of compounding matter most, for both personas.
- Principle 4, _Estimates, never promises_: a single projected number implies certainty that doesn't exist. A Band based on real history shows the range honestly (ADR 0009).
- Percentiles don't add up. In golden case G9, the sum of the three Accounts' p10 values is $1,297,027.05, but the correct p10 of the total is $1,336,636.82. The total therefore needs its own Band, from Accounts that share the same market years. Net worth builds on this later.

## Glossary

- Uses: Cents, Basis points (bps), Period, Horizon, Today's dollars, Nominal, Account, EmployerMatch, Band, Assumptions, Baseline, Scenario, Comparison, Projection, Net worth, Earner, Tip, GlossaryTerm.
- New terms (added to product.md by Task 1):
  - **AccountType**: the kind of an Account: `401k`, `roth-401k`, `ira`, `roth-ira`, `hsa`, `brokerage` or `savings`. In v1 it is a label for the tax treatment: growth math is the same for all of them.
  - **ContributionGrowth**: the yearly rate at which contributions, and the pay an EmployerMatch is based on, rise in a Projection. By default it equals the inflation Assumption, so contributions keep their purchasing power.
  - **HistoricalReturns**: the bundled dataset of yearly US returns for stocks, bonds and cash, plus consumer prices (CPI-U), 1928–2025.
  - **MarketPath**: one simulated market history: a 50-year sequence of HistoricalReturns years, sampled in blocks of consecutive years. In one run, every Account follows the same MarketPath.
  - **GrowthProjection**: the month-by-month result of growing a set of Accounts: for each Period, a Band of balances per Account and for the total, plus cumulative contributions and EmployerMatch, in Today's dollars and Nominal.
- Changed term (Task 1): **EmployerMatch** gets its own entry: a rule of 1 to 3 tiers for how much an employer adds to an Account. Each tier matches a percentage of the contributions that fall within a slice of pay, for example "50% of contributions up to 6% of pay", or "100% of the first 3% of pay, then 50% of the next 2%". It is shown as an extra inflow.

## Scope

### In scope

- `src/data/historicalReturns.json`: 98 years of nominal returns in bps, December CPI-U, and the December 1927 base CPI. `src/data/SOURCES.md` records provenance. `src/data/historicalReturns.ts` parses the JSON with Zod and exports it.
- `src/schemas/returns.ts`, `src/schemas/account.ts`, `src/schemas/growth.ts`. Types come from `z.infer`.
- `src/engine/growth/`: seeded RNG, MarketPath sampling, monthly growth factors, ContributionGrowth, EmployerMatch, percentiles and `simulateGrowth()`.
- Golden fixture `src/engine/__fixtures__/growth.ts`. Property tests with fast-check.
- Docs: Glossary changes, the "Return dataset licensing" open question resolved, and draft ADR 0019 (Proposed).

### Out of scope

- Any UI, chart, Tip copy, FinancialProfile change, Dexie change or migration.
- The Comlink worker entry point (ADR 0011), and the fast main-thread median path for dragging. A later spec adds both.
- Withdrawals, retirement drawdown, loans from Accounts and vesting of the EmployerMatch.
- Fund fees, taxes on dividends, interest or gains, and tax due on withdrawal.
- IRS contribution limits and catch-up contributions. The engine simulates whatever amount is entered.
- An annual dollar cap on EmployerMatch, employer contributions that don't depend on the employee's, and employer HSA contributions.
- Allocations that change over time (target-date glide paths) or drift without rebalancing.
- A user-entered savings rate (APY). The `cash` asset class uses historical 3-month T-bill returns.
- Other asset classes and non-US data. Combining growth with Debts, Assets or Net worth.

## Acceptance criteria

All amounts are Cents. Rates are bps. Periods are 0-based indexes. Bands are written p10 / p50 / p90. Golden IDs (G1–G11) refer to `src/engine/__fixtures__/growth.ts`. Unless a case says otherwise, inflation is 300, ContributionGrowth equals inflation, there are 1,000 runs, `blockYears` is 5 and `seed` is 1.

**Dataset**

- **AC-1**: `historicalReturns` holds exactly the 98 consecutive years 1928–2025 and a 1927 base CPI of 17,300 (thousandths). Every value equals plan.md Appendix A. Spot checks:
  - 1931 `stocksBps` −4,384;
  - 2008 `stocksBps` −3,655 and `bondsBps` 2,010;
  - 2025: `stocksBps` 1,778, `bondsBps` 780, `cashBps` 421, `cpiThousandths` 324,054.
- **AC-2**: Given the returns compounded from $100 at the start of 1928, then the result is within 0.1% of the source's published "Value of $100" column: stocks $1,157,598.95 and cash $2,578.30 at the end of 2025, and bonds $7,159.45 at the end of 2024 (see EC-13 for bonds in 2025).
- **AC-3**: `src/data/SOURCES.md` records, for each series: the source, URL, retrieval date, units, transformation, usage terms as quoted from the source, and the known discrepancy in EC-13.

**Growth**

- **AC-4** (G1): Given a synthetic dataset with a constant 6% stock return and flat CPI, an Account with balance 1,000,000, 100% stocks, no contribution, inflation 0 and 100 runs, when 120 Periods are simulated, then p10 = p50 = p90 = 1,004,868 at Period 0 and 1,790,846 at Period 119. The unrounded closed form is 1,000,000 × 1.06¹⁰ = 1,790,847.70; the difference is monthly rounding.
- **AC-5** (G2): Given G1's dataset, balance 0 and a monthly contribution of 50,000, then the balance is 50,000 at Period 0 (contributions are made at the end of the Period), 100,243 at Period 1 and 8,123,672 at Period 119. This equals the future-value-of-an-annuity formula, 8,123,672.12, rounded.
- **AC-6**: Within a run, for each Account and Period: endBalance = startBalance + `roundCents(startBalance × (f − 1))` + contribution + EmployerMatch, where f is the monthly growth factor of the MarketPath's year `floor(period / 12)`. f is the twelfth root of (1 + allocation-weighted real return) × (1 + inflation). An asset class's real growth is (1 + nominal return) × previous December CPI ÷ this December's CPI.
- **AC-7** (G9): Given the bundled dataset, Horizon 360 and these three Accounts:
  - A: `401k`, balance 2,500,000, contribution 50,000, allocation 8,000 / 2,000 / 0, one match tier of 5,000 bps on 600 bps of pay, `grossMonthlyPay` 500,000;
  - B: `savings`, balance 1,000,000, contribution 20,000, allocation 0 / 0 / 10,000;
  - C: `roth-ira`, balance 500,000, contribution 10,000, allocation 6,000 / 3,000 / 1,000;

  then at Period 359:

  | Series | Nominal                                 | Today's dollars                        |
  | ------ | --------------------------------------- | -------------------------------------- |
  | A      | 98,779,030 / 194,575,598 / 395,084,340  | 40,695,652 / 80,162,570 / 162,769,517  |
  | B      | 16,103,510 / 20,875,746 / 27,524,597    | 6,634,433 / 8,600,531 / 11,339,770     |
  | C      | 14,820,165 / 25,311,838 / 44,510,753    | 6,105,712 / 10,428,142 / 18,337,841    |
  | Total  | 133,663,682 / 242,746,692 / 463,243,425 | 55,067,667 / 100,008,423 / 190,850,158 |

**Contributions and EmployerMatch**

- **AC-8** (G6, G7): The contribution in Period p is `roundCents(monthlyContribution × (1 + ContributionGrowth)^(p / 12))`, so Period 0 pays exactly the entered amount. For 50,000 a month over 360 Periods with zero real returns and inflation 300:
  - ContributionGrowth left out (G6, equal to inflation): cumulative contributions are 28,935,654 Nominal and 17,955,720 in Today's dollars. Each Period's contribution is worth 49,877 in Today's dollars.
  - ContributionGrowth 0 (G7): 18,000,000 Nominal and 11,921,099 in Today's dollars.
- **AC-9** (G4): Given one tier `{ matchRateBps: 5,000, payShareBps: 600 }`, pay 500,000 and contribution 50,000, then the monthly EmployerMatch is 15,000 (50% of 6% of pay). At contribution 20,000 it is 10,000.
- **AC-10** (G5): Given tiers `[{ 10,000, 300 }, { 5,000, 200 }]` and pay 500,000, then contributions of 10,000, 20,000, 25,000 and 40,000 are matched with 10,000, 17,500, 20,000 and 20,000.
- **AC-11**: The pay used for the match grows with ContributionGrowth, like the contribution. The match is computed exactly from that Period's whole-cent contribution and pay, and rounded once.

**Bands and views**

- **AC-12**: A Band's p-th percentile over N runs is the nearest-rank value: the `ceil(p × N / 100)`-th smallest. For 1,000 runs these are the 100th, 500th and 900th. Percentiles are taken separately for each Period, and the total's Band is taken over each run's summed balance.
- **AC-13** (G3): A Today's-dollars amount for the end of Period p is `roundCents(nominal / (1 + inflation)^((p + 1) / 12))`. Given balance 1,000,000, zero real returns and inflation 300, then Period 359 is 2,427,260 Nominal and 999,999 in Today's dollars. Cumulative contributions in Today's dollars are the running sum of each Period's deflated amount.
- **AC-14**: For every valid input and Period, in both views: 0 ≤ p10 ≤ p50 ≤ p90, and every amount is Cents. The total's cumulative contributions and EmployerMatch equal the sums over Accounts. With one Account, the total equals that Account's series.

**Determinism and comparability**

- **AC-15**: Given the same input and dataset twice, `simulateGrowth` returns deep-equal results and mutates nothing. For seed 1, `createRng` first returns 0.6270739405881613, 0.002735721180215478 and 0.5274470399599522.
- **AC-16**: MarketPaths depend only on `seed`, `runs`, `blockYears` and the number of dataset years. With the same assumptions and seed:
  - a shorter Horizon gives exactly the first rows of a longer one;
  - adding, removing or editing one Account never changes another Account's Bands;
  - raising a contribution never lowers any percentile.
- **AC-17** (G8): Given the synthetic 20-year dataset of varying returns, two Accounts, inflation 250, ContributionGrowth 400, 100 runs, `blockYears` 3 and seed 42, then the total at Period 35 is 2,830,732 / 2,980,143 / 3,189,509 Nominal and 2,628,616 / 2,767,359 / 2,961,776 in Today's dollars.
- **AC-18**: `src/engine/growth/` passes the engine ESLint boundary: no clock, no `Math.random()`, no import from `src/data/`. The dataset is a function argument. Every result parses with `GrowthProjectionSchema`.

**Schemas and docs**

- **AC-19**: The schemas accept exactly:
  - `type` from the 7 AccountTypes; `balance` and `monthlyContribution` non-negative Cents;
  - an allocation of three non-negative integer bps that sum to 10,000;
  - 1–3 match tiers, each `matchRateBps` 1–20,000 and `payShareBps` 1–10,000, with `payShareBps` summing to at most 10,000;
  - `employerMatch` only on `401k` and `roth-401k`, and only together with `grossMonthlyPay`;
  - `inflationBps` and `contributionGrowthBps` 0–2,000; `runs` 100–10,000; `blockYears` 1–20; `seed` 0–4,294,967,295; 1–20 Accounts; Horizon 1–600.

  Missing Assumptions parse as `inflationBps` 300, `runs` 1,000 and `blockYears` 5. A missing `contributionGrowthBps` stays missing and means "equal to inflation".

- **AC-20**: product.md's Glossary contains the 5 new terms and the changed EmployerMatch entry exactly as above, its "Return dataset licensing" question is marked resolved by ADR 0019, and `docs/decisions/0019-growth-simulation-model.md` exists with `Status: Proposed`.

## Edge cases

- **EC-1** (G11): balance 0 and contribution 0 → every Band is 0 / 0 / 0. No error and no `-0`.
- **EC-2**: Horizon 1 → one row. Horizon 600 → 600 rows, using all 50 years of each MarketPath.
- **EC-3**: contribution 0 with an EmployerMatch → match 0. `grossMonthlyPay` 0 → match 0.
- **EC-4**: a contribution above the last tier's slice of pay → the match stays at its maximum, and the whole contribution is still added.
- **EC-5**: a contribution larger than `grossMonthlyPay` → accepted. The engine doesn't check affordability or IRS limits.
- **EC-6**: an exact half-cent match (contribution 1, one tier of 5,000 bps on 10,000 bps of pay, pay 100) → 0.5 rounds to 1.
- **EC-7** (G10): balance 1,000,000,000 (= $10M), 100% stocks, Horizon 600 → Period 599 Nominal 26,105,739,606 / 121,030,837,145 / 519,035,902,221. If any amount would leave the safe-integer range, the engine throws a `RangeError` and never loses precision silently.
- **EC-8**: a crash year (1931, stocks −43.84%) → balances fall but never go below 0.
- **EC-9**: a block that starts near the end of the dataset wraps around: index 97 (2025) is followed by index 0 (1928). Every year is therefore equally likely to be sampled.
- **EC-10**: `blockYears` that doesn't divide 50 (e.g. 3) → the last block is cut so that each MarketPath has exactly 50 years.
- **EC-11**: inflation 0 → Nominal and Today's dollars are identical (G1, G2).
- **EC-12**: a dataset with fewer than 20 years, a gap or duplicate year, a base CPI for the wrong year, a CPI of 0 or less, or a return of −10,000 bps or less → rejected by `HistoricalReturnsSchema`.
- **EC-13**: the source's 2025 bond return is shown as 7.80%, but its cumulative column implies 8.29%. The dataset uses 780 bps. Recomputing a 10-year bond's return from year-end Treasury yields (4.58% → 4.18%, FRED `DGS10`) gives 7.80%, and the same formula reproduces the source's 2024 value, −1.64%.
- **EC-14**: zero Accounts, more than 20 Accounts, an allocation summing to 9,999 or 10,001, 0 or 4 tiers, tiers covering more than 100% of pay, a match on an `ira`, a match without `grossMonthlyPay`, or negative, fractional or non-numeric values → rejected.

## Copy and education constraints

This spec ships no UI copy. These are constraints for the later UI spec that consumes this engine:

- Always show the Band, never p50 alone. Label it "estimated", with pessimistic / median / optimistic: "In this simulation, this account could be worth between $407,000 and $1,628,000 in today's dollars, with a median of $802,000" (G9, Account A). Never "will" or "guaranteed".
- Say near every Band that past returns don't guarantee future ones, and that US history since 1928 is among the best on record: other markets and periods did worse (ADR 0012).
- Assumptions shown next to a GrowthProjection:
  - inflation, ContributionGrowth, number of runs and block length;
  - "Based on US history, 1928–2025", with the sources;
  - the allocation stays constant (rebalanced), and there are no withdrawals;
  - fees, taxes and IRS contribution limits are not included. Real results after fees and taxes would be lower;
  - the EmployerMatch is counted as fully vested and has no yearly dollar cap. A real match could be lower;
  - `cash` grows at historical 3-month T-bill returns, not at the user's own savings rate.
- A percentile is not a probability of success, and the p10 line is not the worst case. About one in ten runs ended lower.
- Each Band line joins a separate percentile at each Period. It is not one market history.
- Candidate Tips: "If your employer offers a match, it adds money when you contribute. You may need to stay in the job for some time before all of it is yours to keep." "Contributions made early have more years to compound." These are arithmetic consequences, not instructions (ADR 0009).
- Candidate GlossaryTerms: 401(k), Roth, IRA, HSA, employer match, allocation, stocks, bonds, inflation, today's dollars, percentile, compound growth.

## Decisions log

- Q: Which dataset, given that the licensing question is open? → A: Damodaran (NYU) returns plus BLS CPI-U, with attribution and the usage statement quoted in SOURCES.md. The question is marked resolved. (user)
- Q: How do contributions change over time? → A: A configurable growth rate that defaults to the inflation Assumption. (user)
- Q: One Account or all together? → A: All Accounts together on shared MarketPaths, with a Band per Account and for the total. (user)
- Q: Bootstrap defaults? → A: 1,000 runs, 5-year blocks. (user)
- Q: EmployerMatch shape? → A: 1 to 3 tiers, with no annual dollar cap. (user)
- Q: IRS contribution limits? → A: Out of scope, stated as an assumption. (user)
- Q: Default inflation? → A: 300 bps. The dataset's own average is 3.04% a year (December 1927 to December 2025). (user; checked against the data)
- Q: Allocation over time? → A: Constant mix. (user)
- Q: Can the EmployerMatch decrease when pay rises? (found during T12) → A: Yes, when a later tier has a higher rate: higher pay widens the earlier, lower-rate slice. plan.md's test property now covers only tiers whose rates never rise. No acceptance criterion changed. (user)
- Q: Status of ADR 0019? → A: Drafted as Proposed (AC-20), then accepted by the user on 2026-12-24, after review added the rounding rule, the views, the RNG and the code in `src/data/`. AC-20 describes the draft and stays as written. plan.md keeps the original draft text. (user)
- Q: Which other simplifications must the later UI show? (found at review) → A: Vesting and a yearly cap on the EmployerMatch, and T-bill returns for `cash`. The EmployerMatch Tip is now conditional. (user)
- The following were proposed in the scope summary and confirmed by the user: the 7 AccountTypes, with a match only on 401(k) types; wrap-around blocks; end-of-Period contributions; one ContributionGrowth rate for contributions and pay; both views returned; one `roundCents()` per money amount per Period; a deterministic twelfth root instead of `Math.pow`; the loader in `src/data/`; no worker.
- The following details were chosen by Claude while writing, and are open to change at review: nearest-rank percentiles, the mulberry32 RNG, MarketPaths always 50 years long, 780 bps for bonds in 2025 (EC-13), and the input limits in AC-19.
