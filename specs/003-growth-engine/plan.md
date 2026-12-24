# 003. Plan

## Approach

Build bottom-up, test-first:

1. Docs: Glossary terms, the resolved licensing question and draft ADR 0019.
2. Schemas: HistoricalReturns, then Account and EmployerMatch, then the growth input and GrowthProjection.
3. The dataset and its loader (⚠ approval), copied from Appendix A.
4. The golden fixture (⚠ approval), produced by the independent reference script in Appendix B.
5. Small pure helpers, each with property and golden tests.
6. `simulateGrowth`, first on synthetic data, then on the bundled dataset, then the cross-cutting invariants.

**Algorithm**

```
growth = contributionGrowthBps ?? inflationBps
rng    = createRng(seed)
paths  = runs × sampleMarketPath(rng, dataset.years.length, blockYears)   // 50 year indexes each
factor[account][year] = monthlyGrowthFactor(...)                          // precomputed once

for each Period p in 0 … horizonPeriods − 1:
  per Account (the same in every run):
    contribution = roundCents(monthlyContribution × growthIndex(growth, p))
    pay          = roundCents(grossMonthlyPay × growthIndex(growth, p))
    match        = employerMatch(contribution, pay, tiers)
  per run r, per Account a:
    f       = factor[a][paths[r][floor(p / 12)]]
    balance = balance + roundCents(balance × (f − 1)) + contribution + match
  per run r: total = sum of its balances
  Bands  = nearest-rank p10 / p50 / p90 over runs, per Account and for the total
  today  = roundCents(nominal / growthIndex(inflationBps, p + 1))
```

The loop goes Period by Period across all runs. Only the current balances are kept (runs × Accounts), not every run's full history.

**Precision strategy**

- Growth factors are irrational, so exact rationals (as in the debt engine) are not possible. The engine uses doubles for factors and `roundCents()` for every money amount, once per Period.
- `Math.pow` and `Math.cbrt` may differ between JavaScript engines. The engine uses only `+`, `−`, `×`, `÷` and `Math.sqrt`, which IEEE 754 and ECMAScript define exactly (`Math.sqrt` is correctly rounded in every current engine). The same seed therefore gives the same Cents in every browser.
- `twelfthRoot(x)` = the cube root of `Math.sqrt(Math.sqrt(x))`, by 10 Newton steps from 1: `y = (2 * y + a / (y * y)) / 3`. The relative error of `twelfthRoot(x)¹²` was below 3 × 10⁻¹⁵ for x from 0.2 to 3.
- **Keep the order of operations shown in the Engine table.** The golden values depend on it in rare half-cent cases.
- The EmployerMatch is an exact rational, rounded through `ratioForRounding` from `@/engine/loans/ratioForRounding`.

**Inputs are trusted inside the engine.** Input and dataset are parsed at the boundary (ADR 0007).

## Schemas (src/schemas)

`src/schemas/returns.ts` (new):

- `ReturnBpsSchema = z.int().min(-9_999).max(100_000)`: a yearly return, which may be negative. `BasisPointsSchema` stays non-negative.
- `HistoricalYearSchema = z.object({ year: z.int(), stocksBps: ReturnBpsSchema, bondsBps: ReturnBpsSchema, cashBps: ReturnBpsSchema, cpiThousandths: z.int().positive() })`. Returns are Nominal. `cpiThousandths` is the December CPI-U index × 1,000.
- `HistoricalReturnsSchema = z.object({ baseCpi: z.object({ year: z.int(), cpiThousandths: z.int().positive() }), years: z.array(HistoricalYearSchema).min(20) })`, refined so that years are consecutive and `baseCpi.year` is the year before the first (EC-12).

`src/schemas/account.ts` (new):

- `AccountTypeSchema = z.enum(['401k', 'roth-401k', 'ira', 'roth-ira', 'hsa', 'brokerage', 'savings'])`
- `AllocationSchema = z.object({ stocksBps, bondsBps, cashBps })`, each `BasisPointsSchema`, refined to sum to 10,000: "Allocation must add up to 100%."
- `EmployerMatchTierSchema = z.object({ matchRateBps: BasisPointsSchema.min(1).max(20_000), payShareBps: BasisPointsSchema.min(1).max(10_000) })`. `payShareBps` is the **width** of the tier's slice of pay, so tiers can't overlap: "100% of the first 3%, then 50% of the next 2%" is `[{ 10_000, 300 }, { 5_000, 200 }]`.
- `EmployerMatchSchema = z.object({ tiers: z.array(EmployerMatchTierSchema).min(1).max(3) })`, refined so that `payShareBps` sums to at most 10,000: "Match tiers can't cover more than 100% of pay."
- `AccountSchema = z.object({ type: AccountTypeSchema, balance: NonNegativeCentsSchema, monthlyContribution: NonNegativeCentsSchema, allocation: AllocationSchema, employerMatch: EmployerMatchSchema.optional() })`, refined on path `['employerMatch']`: "Only 401(k) accounts can have an employer match."

`src/schemas/growth.ts` (new):

- `BandSchema = z.object({ p10, p50, p90 })`, each `NonNegativeCentsSchema`, refined to p10 ≤ p50 ≤ p90.
- `GrowthAssumptionsSchema = z.object({ inflationBps: BasisPointsSchema.max(2_000).default(300), contributionGrowthBps: BasisPointsSchema.max(2_000).optional(), runs: z.int().min(100).max(10_000).default(1_000), blockYears: z.int().min(1).max(20).default(5) })`
- `AccountGrowthInputSchema = z.object({ account: AccountSchema, grossMonthlyPay: NonNegativeCentsSchema.optional() })`, refined so that an `employerMatch` requires `grossMonthlyPay`. Pay belongs to the Earner, not the Account, so it is passed next to the Account and not stored on it.
- `GrowthSimulationInputSchema = z.object({ accounts: z.array(AccountGrowthInputSchema).min(1).max(20), horizonPeriods: HorizonSchema, assumptions: GrowthAssumptionsSchema, seed: z.int().min(0).max(4_294_967_295) })`
- `GrowthRowSchema = z.object({ period: PeriodSchema, balance: BandSchema, cumulativeContributions: NonNegativeCentsSchema, cumulativeEmployerMatch: NonNegativeCentsSchema })`. `balance` is the end-of-Period balance.
- `GrowthSeriesSchema = z.object({ todaysDollars: z.array(GrowthRowSchema).max(600), nominal: z.array(GrowthRowSchema).max(600) })`
- `GrowthProjectionSchema = z.object({ accounts: z.array(GrowthSeriesSchema), total: GrowthSeriesSchema })`. `accounts` is in input order.

The FinancialProfile is **unchanged**.

## Engine (src/engine)

All files are in `src/engine/growth/`. Imports: `./sibling`, `@/engine/money`, `@/engine/loans/ratioForRounding` and types from `@/schemas` (ADR 0014).

| File                     | Export                                                                                                                 | Exact computation                                                                                                                                                                                         | Rounding                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `rng.ts`                 | `type Rng = () => number`, `createRng(seed: number): Rng`                                                              | mulberry32, returning [0, 1)                                                                                                                                                                              | None                                                           |
| `growthIndex.ts`         | `twelfthRoot(x: number): number`, `growthIndex(rateBps: number, months: number): number`                               | `f = (10_000 + rateBps) / 10_000`. Start at 1, multiply by `f` for each full year, then by `twelfthRoot(f)` for each remaining month                                                                      | None                                                           |
| `marketPath.ts`          | `MARKET_PATH_YEARS = 50`, `sampleMarketPath(rng: Rng, yearCount: number, blockYears: number): number[]`                | Block start `Math.floor(rng() * yearCount)`, then `(start + k) % yearCount`. Cut to 50                                                                                                                    | None                                                           |
| `monthlyGrowthFactor.ts` | `monthlyGrowthFactor(year: HistoricalYear, previousCpi: number, allocation: Allocation, inflationBps: number): number` | `g(bps) = ((10_000 + bps) * previousCpi) / (10_000 * year.cpiThousandths)`; `real = (stocks * g + bonds * g + cash * g) / 10_000` in that order; `twelfthRoot(real * ((10_000 + inflationBps) / 10_000))` | None                                                           |
| `employerMatch.ts`       | `employerMatch(contribution: Cents, pay: Cents, tiers: readonly EmployerMatchTier[]): Cents`                           | BigInt cent·bps²: each tier matches `min(remaining, pay × payShareBps) × matchRateBps`. Divide the sum by 10⁸                                                                                             | One `roundCents(ratioForRounding(…))`                          |
| `percentile.ts`          | `nearestRankBand(values: Float64Array): Band`                                                                          | Sorts a copy numerically, index `Math.ceil((p * n) / 100) - 1`                                                                                                                                            | None (picks existing Cents)                                    |
| `simulateGrowth.ts`      | `simulateGrowth(input: GrowthSimulationInput, dataset: HistoricalReturns): GrowthProjection`                           | The algorithm above                                                                                                                                                                                       | `roundCents` per contribution, pay, growth and deflated amount |

Balances are held in one `Float64Array` per Account. Each updated balance goes through `cents()` or `addCents()`, so an unsafe value throws (EC-7).

## Data (src/data)

- `historicalReturns.json`: `{ "baseCpi": …, "years": […] }`, exactly Appendix A.
- `historicalReturns.ts`: `export const historicalReturns: HistoricalReturns = HistoricalReturnsSchema.parse(json)`. It lives here because the engine may not import data (ADR 0014). Callers pass it to `simulateGrowth`.
- `SOURCES.md`:
  - **Returns:** Aswath Damodaran, NYU Stern, "Historical Returns on Stocks, Bonds and Bills", updated January 5, 2026, retrieved 2026-12-23 from <https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/histretSP.html>. Columns used: S&P 500 (includes dividends), 3-month T.Bill (the year's average rate) and US T. Bond (10-year). Published percentages with two decimals × 100 = bps, with no rounding.
  - **Usage terms**, from <https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datahistory.html>: "I hope you find this data useful and there are no strings attached." and "If you do use my data and wish to acknowledge that you did get the data off my site, I thank you. If not, I will not lose any sleep and you should not either." There is no formal licence, and the page names its own inputs only as "Multiple data services".
  - **CPI-U:** US Bureau of Labor Statistics, all items, US city average, not seasonally adjusted, December values, retrieved 2026-12-23 through FRED series `CPIAUCNS` (<https://fred.stlouisfed.org/series/CPIAUCNS>). Index × 1,000.
  - **Known discrepancy:** bonds in 2025 (EC-13).
  - **Updating:** a reviewed change, through a new spec that also regenerates the golden values.

## Persistence (src/db)

Unchanged. No migration.

## Workers

None in this spec. `simulateGrowth` takes and returns plain data and uses a numeric `seed`, so a later Comlink wrapper needs no engine change. A JavaScript prototype ran G9 (3 Accounts, 360 Periods, 1,000 runs) in about 0.1 s on a development Mac. Phones will be slower, which is why ADR 0011 puts Band runs in a worker.

## UI (src/features, src/ui)

None in this spec.

## Files to touch

| Path                                             | New/Modify | Why                                         | Protected?                           |
| ------------------------------------------------ | ---------- | ------------------------------------------- | ------------------------------------ |
| `docs/product.md`                                | Modify     | Glossary, resolved question (AC-20)         | No                                   |
| `docs/decisions/0019-growth-simulation-model.md` | New        | Draft ADR, `Status: Proposed`               | New Proposed ADRs allowed (ADR 0016) |
| `src/schemas/returns.ts`, `.test.ts`             | New        | HistoricalReturns                           | No                                   |
| `src/schemas/account.ts`, `.test.ts`             | New        | Account, allocation, EmployerMatch          | No                                   |
| `src/schemas/growth.ts`, `.test.ts`              | New        | Band, input, GrowthProjection               | No                                   |
| `src/data/historicalReturns.json`, `SOURCES.md`  | New        | Dataset and provenance                      | **Yes, ⚠ needs approval**            |
| `src/data/historicalReturns.ts`, `.test.ts`      | New        | Loader and dataset checks                   | **Yes, ⚠ needs approval**            |
| `src/data/growthOnHistory.test.ts`               | New        | G9 and G10. Engine tests can't import data  | **Yes, ⚠ needs approval**            |
| `src/data/.gitkeep`                              | Delete     | The folder now has files                    | **Yes, ⚠ needs approval**            |
| `src/engine/__fixtures__/growth.ts`              | New        | Golden cases G1–G11                         | **Yes, ⚠ needs approval**            |
| `src/engine/growth/*.ts`, `*.test.ts`            | New        | The 7 modules above, plus `fixture.test.ts` | No                                   |
| `src/engine/growth/.gitkeep`                     | Delete     | The folder now has code                     | No                                   |

## Tests

**Property tests (fast-check).** Use 100 runs and short Horizons in most properties to keep the suite fast. Arbitraries: balance 0–1,000,000,000; contribution 0–1,000,000; allocations summing to 10,000; inflation and ContributionGrowth 0–2,000; synthetic datasets of 20–30 years with returns −9,000–10,000.

- `createRng`: values in [0, 1), and the same seed gives the same sequence.
- `twelfthRoot`: `twelfthRoot(x)¹²` is within 10⁻¹³ (relative) of x for x in 0.2–3. `growthIndex` is 1 at 0 months or 0 bps, and never decreases with months.
- `sampleMarketPath`: always 50 indexes, all in range. Within a block each index follows the previous one, modulo the year count.
- `monthlyGrowthFactor`: always positive, and between the factors of the best and worst single asset class that year.
- `employerMatch`: equals an independent BigInt calculation, never decreases with contribution, and never exceeds the match on the full pay slices. It never decreases with pay when tier rates never rise. When a later tier has a higher rate it can: higher pay widens the earlier, lower-rate slice.
- `nearestRankBand`: p10 ≤ p50 ≤ p90, every value is an input value, and input order doesn't matter.
- `simulateGrowth`: AC-14, AC-15 and AC-16, balances never negative (EC-8), and Nominal equal to Today's dollars at 0 inflation (EC-11).

**Golden cases** (`src/engine/__fixtures__/growth.ts`)

| ID  | Dataset            | Case                                             | Reference                                          |
| --- | ------------------ | ------------------------------------------------ | -------------------------------------------------- |
| G1  | constant 6% stocks | Lump sum, 120 Periods                            | Closed form 1.06¹⁰, script, 60-digit decimal check |
| G2  | constant 6% stocks | 50,000 a month, 120 Periods                      | Annuity future value, script, decimal check        |
| G3  | zero returns       | Inflation 300, 360 Periods                       | Closed form 1.03³⁰, script, decimal check          |
| G4  | zero returns       | One-tier match, 12 Periods                       | By hand: 12 × 65,000 = 780,000                     |
| G5  | zero returns       | Two-tier match, 12 Periods                       | By hand: 12 × 37,500 = 450,000                     |
| G6  | zero returns       | ContributionGrowth = inflation, 360 Periods      | Script, decimal check                              |
| G7  | zero returns       | ContributionGrowth 0, 360 Periods                | Script, decimal check                              |
| G8  | synthetic, varying | Two Accounts, 3-year blocks, seed 42, 36 Periods | Script                                             |
| G9  | bundled            | Three Accounts, 1,000 runs, 360 Periods          | Script                                             |
| G10 | bundled            | $10M, 100% stocks, 600 Periods                   | Script                                             |
| G11 | bundled            | Empty Account, 12 Periods                        | By hand: 0                                         |

- "Zero returns" means flat CPI and 0 bps for every asset class, so real returns are 0. The constant datasets have 20 years.
- G8's dataset has 20 years, 2001–2020. For i = 0–19, the returns (stocks, bonds, cash) are entry `i % 5` of (2000, 300, 200), (−1000, 800, 300), (1500, −200, 100), (500, 400, 0), (−2500, 1000, 50), with 10 × i added to stocks. CPI is 100,000 + 3,000 × (i + 1), from a base of 100,000 in 2000.
- G8's Accounts are a `401k` (balance 1,000,000, contribution 20,000, allocation 6,000 / 3,000 / 1,000, pay 400,000, tiers `[{ 10,000, 300 }, { 5,000, 200 }]`) and a `savings` (balance 300,000, contribution 5,000, 100% cash).
- **How the values were checked:** Appendix B (Python 3) produced them. A separate JavaScript port gave identical results for every Period of all 11 cases. For G1, G2, G3, G6 and G7, a third calculation with 60-digit decimals gave the same final Cents.

Golden values, as p10 / p50 / p90. G1–G7 have one Account and equal percentiles, so one value is shown. Cumulative figures are contributions, then EmployerMatch.

| ID  | Period | Nominal    | Today's dollars | Cumulative, Nominal | Cumulative, Today's dollars |
| --- | ------ | ---------- | --------------- | ------------------- | --------------------------- |
| G1  | 0      | 1,004,868  | 1,004,868       | 0, 0                | 0, 0                        |
| G1  | 119    | 1,790,846  | 1,790,846       | 0, 0                | 0, 0                        |
| G2  | 0      | 50,000     | 50,000          | 50,000, 0           | 50,000, 0                   |
| G2  | 1      | 100,243    | 100,243         | 100,000, 0          | 100,000, 0                  |
| G2  | 119    | 8,123,672  | 8,123,672       | 6,000,000, 0        | 6,000,000, 0                |
| G3  | 0      | 1,002,466  | 1,000,000       | 0, 0                | 0, 0                        |
| G3  | 119    | 1,343,916  | 1,000,000       | 0, 0                | 0, 0                        |
| G3  | 359    | 2,427,260  | 999,999         | 0, 0                | 0, 0                        |
| G4  | 0      | 65,000     | 65,000          | 50,000, 15,000      | 50,000, 15,000              |
| G4  | 11     | 780,000    | 780,000         | 600,000, 180,000    | 600,000, 180,000            |
| G5  | 0      | 37,500     | 37,500          | 20,000, 17,500      | 20,000, 17,500              |
| G5  | 11     | 450,000    | 450,000         | 240,000, 210,000    | 240,000, 210,000            |
| G6  | 0      | 50,000     | 49,877          | 50,000, 0           | 49,877, 0                   |
| G6  | 119    | 8,043,658  | 5,985,237       | 6,972,400, 0        | 5,985,240, 0                |
| G6  | 359    | 43,583,244 | 17,955,719      | 28,935,654, 0       | 17,955,720, 0               |
| G7  | 0      | 50,000     | 49,877          | 50,000, 0           | 49,877, 0                   |
| G7  | 119    | 6,972,399  | 5,188,120       | 6,000,000, 0        | 5,188,116, 0                |
| G7  | 359    | 28,935,653 | 11,921,106      | 18,000,000, 0       | 11,921,099, 0               |

| ID  | Period | Series  | Nominal                                            | Today's dollars                                  | Cumulative, Nominal   | Cumulative, Today's dollars |
| --- | ------ | ------- | -------------------------------------------------- | ------------------------------------------------ | --------------------- | --------------------------- |
| G8  | 0      | A       | 1,026,066 / 1,039,373 / 1,046,445                  | 1,023,957 / 1,037,236 / 1,044,294                | 20,000, 16,000        | 19,959, 15,967              |
| G8  | 0      | B       | 305,020 / 305,254 / 305,730                        | 304,393 / 304,627 / 305,102                      | 5,000, 0              | 4,990, 0                    |
| G8  | 0      | Total   | 1,331,224 / 1,344,312 / 1,351,914                  | 1,328,488 / 1,341,549 / 1,349,135                | 25,000, 16,000        | 24,949, 15,967              |
| G8  | 35     | A       | 2,330,424 / 2,480,373 / 2,676,076                  | 2,164,030 / 2,303,273 / 2,485,003                | 762,821, 610,257      | 733,965, 587,172            |
| G8  | 35     | B       | 499,770 / 508,081 / 519,373                        | 464,086 / 471,804 / 482,289                      | 190,702, 0            | 183,490, 0                  |
| G8  | 35     | Total   | 2,830,732 / 2,980,143 / 3,189,509                  | 2,628,616 / 2,767,359 / 2,961,776                | 953,523, 610,257      | 917,455, 587,172            |
| G9  | 0      | A       | 2,533,699 / 2,590,670 / 2,618,787                  | 2,527,466 / 2,584,296 / 2,612,344                | 50,000, 15,000        | 49,877, 14,963              |
| G9  | 0      | B       | 1,020,042 / 1,022,960 / 1,025,406                  | 1,017,532 / 1,020,443 / 1,022,883                | 20,000, 0             | 19,951, 0                   |
| G9  | 0      | C       | 506,572 / 514,321 / 518,740                        | 505,326 / 513,056 / 517,464                      | 10,000, 0             | 9,975, 0                    |
| G9  | 0      | Total   | 4,062,134 / 4,128,483 / 4,160,691                  | 4,052,140 / 4,118,326 / 4,150,455                | 80,000, 15,000        | 79,803, 14,963              |
| G9  | 119    | A       | 13,769,550 / 20,511,276 / 29,719,137               | 10,245,838 / 15,262,316 / 22,113,829             | 6,972,400, 2,091,717  | 5,985,240, 1,795,564        |
| G9  | 119    | B       | 3,935,868 / 4,645,426 / 5,497,008                  | 2,928,655 / 3,456,633 / 4,090,290                | 2,788,957, 0          | 2,394,099, 0                |
| G9  | 119    | C       | 2,338,425 / 3,188,206 / 4,342,336                  | 1,740,008 / 2,372,325 / 3,231,106                | 1,394,478, 0          | 1,197,044, 0                |
| G9  | 119    | Total   | 20,813,164 / 28,383,028 / 39,259,100               | 15,486,949 / 21,119,638 / 29,212,457             | 11,155,835, 2,091,717 | 9,576,383, 1,795,564        |
| G9  | 239    | A       | 38,966,672 / 68,604,612 / 123,010,696              | 21,574,902 / 37,984,710 / 68,108,040             | 16,342,725, 4,902,813 | 11,970,480, 3,591,124       |
| G9  | 239    | B       | 8,739,650 / 10,853,938 / 13,686,309                | 4,838,932 / 6,009,562 / 7,577,777                | 6,537,084, 0          | 4,788,212, 0                |
| G9  | 239    | C       | 6,345,825 / 9,705,478 / 15,326,960                 | 3,513,529 / 5,373,688 / 8,486,166                | 3,268,542, 0          | 2,394,083, 0                |
| G9  | 239    | Total   | 55,619,859 / 89,317,575 / 149,850,997              | 30,795,367 / 49,452,976 / 82,968,864             | 26,148,351, 4,902,813 | 19,152,775, 3,591,124       |
| G9  | 359    | A       | 98,779,030 / 194,575,598 / 395,084,340             | 40,695,652 / 80,162,570 / 162,769,517            | 28,935,654, 8,680,694 | 17,955,720, 5,386,684       |
| G9  | 359    | B       | 16,103,510 / 20,875,746 / 27,524,597               | 6,634,433 / 8,600,531 / 11,339,770               | 11,574,257, 0         | 7,182,332, 0                |
| G9  | 359    | C       | 14,820,165 / 25,311,838 / 44,510,753               | 6,105,712 / 10,428,142 / 18,337,841              | 5,787,128, 0          | 3,591,110, 0                |
| G9  | 359    | Total   | 133,663,682 / 242,746,692 / 463,243,425            | 55,067,667 / 100,008,423 / 190,850,158           | 46,297,039, 8,680,694 | 28,729,162, 5,386,684       |
| G10 | 0      | Account | 983,329,819 / 1,010,923,718 / 1,024,753,107        | 980,910,629 / 1,008,436,641 / 1,022,232,007      | 0, 0                  | 0, 0                        |
| G10 | 119    | Account | 1,275,696,895 / 2,637,690,424 / 4,760,482,397      | 949,238,297 / 1,962,689,394 / 3,542,245,984      | 0, 0                  | 0, 0                        |
| G10 | 239    | Account | 2,423,096,323 / 6,864,022,012 / 16,974,211,348     | 1,341,609,684 / 3,800,442,564 / 9,398,209,270    | 0, 0                  | 0, 0                        |
| G10 | 599    | Account | 26,105,739,606 / 121,030,837,145 / 519,035,902,221 | 5,954,904,027 / 27,607,990,826 / 118,395,763,962 | 0, 0                  | 0, 0                        |
| G11 | 0      | Account | 0 / 0 / 0                                          | 0 / 0 / 0                                        | 0, 0                  | 0, 0                        |
| G11 | 11     | Account | 0 / 0 / 0                                          | 0 / 0 / 0                                        | 0, 0                  | 0, 0                        |

First year indexes of the sampled MarketPaths (tests for `sampleMarketPath`):

- G9, seed 1, 98 years, 5-year blocks. Run 0: 61–65, 0–4, 51–55 (1989–1993, 1928–1932, 1979–1983). Run 1: 44–48, 47–51.
- G8, seed 42, 20 years, 3-year blocks. Run 0: 12–14, 8–10, 17–19, 13–15, 3–5. Run 1: 12–14, 0–2, 9–11, then 16.

**Component and e2e tests:** none, since there is no UI.

## ADR impact

New draft `docs/decisions/0019-growth-simulation-model.md`. It refines ADRs 0011 and 0012 and supersedes neither.

```
# 0019. Growth simulation model: shared MarketPaths, wrap-around blocks, deterministic roots

- Status: Proposed
- Date: 2026-12-23

## Context
ADR 0011 asks for percentile Bands from a block bootstrap of historical real returns, and ADR 0012 for a static US dataset. They leave open the sampling details, how several Accounts combine, how contributions grow, how annual returns become monthly, and whether the dataset may be bundled. Percentiles don't add up, so summing each Account's p10 misstates the total. `Math.pow` may differ between JavaScript engines, which would make the same seed give different Cents.

## Decision
- **Dataset:** Damodaran's nominal returns (1928–2025, bps) and BLS December CPI-U. The author states "no strings attached". SOURCES.md quotes the terms and credits both sources. The engine receives the dataset as an argument.
- **MarketPath:** each run samples 50 years in blocks (default 1,000 runs, 5-year blocks). Blocks wrap from the last year to the first, so every year is equally likely. All Accounts in a run share one MarketPath, and the total has its own Band.
- **Comparability:** paths depend only on the seed and bootstrap settings, never on the Horizon or Accounts. Baseline and Scenario use the same seed and face the same markets.
- **Monthly growth:** constant-mix real return × inflation, then a twelfth root built from `+ − × ÷` and `Math.sqrt` only.
- **Contributions** arrive at the end of the Period and rise smoothly with ContributionGrowth (default: inflation). EmployerMatch has 1–3 tiers.
- **Rounding:** one `roundCents()` per money amount per Period (as in ADR 0018). Percentiles use the nearest rank, so they are real simulated balances.
- Results carry both Today's dollars and Nominal.

## Alternatives considered
- **Non-wrapping blocks:** no artificial 2025 → 1928 join, but the first and last years would be sampled less often.
- **One Account at a time:** simpler, but no correct combined Band.
- **`Math.pow`:** simpler, but not guaranteed to be identical across browsers.
- **Contributions fixed in nominal dollars:** understates saving for people whose pay rises. Still possible with ContributionGrowth 0.
- **Drifting allocation:** portfolios become stock-heavy over decades, which users may not expect.

## Consequences
- The same input gives the same Cents on every device, checked against an independent reference.
- Fees, taxes and IRS limits are not modeled. The UI must say so.
- Wrap-around creates a few sequences that never happened.
- A yearly dataset update changes every Band, so golden values must be regenerated.
- Revisit if the source's terms change, if Bands are too slow on phones, or when withdrawals are modeled.
```

## Approvals needed

- `src/data/**`: the dataset, SOURCES.md, the loader and two test files (T5, T6, T14).
- `src/engine/__fixtures__/growth.ts` (T7).
- No new dependency, tool config change or migration.

## Risks and open follow-ups

- **Dataset terms are informal.** They are a statement on the author's site, not a licence, and the upstream data services are not named. If Finxo becomes a paid product, ask the author for written confirmation.
- **BLS terms were not read.** bls.gov refuses automated requests, so its copyright page could not be checked. US government works are generally in the public domain. Open <https://www.bls.gov/opub/copyright-information.htm> in a browser before approving T5.
- **`ratioForRounding` lives in `engine/loans/`**, and growth now uses it too. Moving it to a shared place is a separate refactor.
- **Wide Bands may surprise users.** In G9, Account A's p90 is about four times its p10. The UI spec needs care here.
- **Follow-ups:** the worker and the fast median path, fees, IRS limit warnings, withdrawals, and Accounts in the FinancialProfile.

## Appendix A: dataset

The content of `src/data/historicalReturns.json`. Returns are Nominal bps. `cpiThousandths` is the December CPI-U index × 1,000.

```json
{
  "baseCpi": { "year": 1927, "cpiThousandths": 17300 },
  "years": [
    { "year": 1928, "stocksBps": 4381, "bondsBps": 84, "cashBps": 308, "cpiThousandths": 17100 },
    { "year": 1929, "stocksBps": -830, "bondsBps": 420, "cashBps": 316, "cpiThousandths": 17200 },
    { "year": 1930, "stocksBps": -2512, "bondsBps": 454, "cashBps": 455, "cpiThousandths": 16100 },
    { "year": 1931, "stocksBps": -4384, "bondsBps": -256, "cashBps": 231, "cpiThousandths": 14600 },
    { "year": 1932, "stocksBps": -864, "bondsBps": 879, "cashBps": 107, "cpiThousandths": 13100 },
    { "year": 1933, "stocksBps": 4998, "bondsBps": 186, "cashBps": 96, "cpiThousandths": 13200 },
    { "year": 1934, "stocksBps": -119, "bondsBps": 796, "cashBps": 28, "cpiThousandths": 13400 },
    { "year": 1935, "stocksBps": 4674, "bondsBps": 447, "cashBps": 17, "cpiThousandths": 13800 },
    { "year": 1936, "stocksBps": 3194, "bondsBps": 502, "cashBps": 17, "cpiThousandths": 14000 },
    { "year": 1937, "stocksBps": -3534, "bondsBps": 138, "cashBps": 28, "cpiThousandths": 14400 },
    { "year": 1938, "stocksBps": 2928, "bondsBps": 421, "cashBps": 7, "cpiThousandths": 14000 },
    { "year": 1939, "stocksBps": -110, "bondsBps": 441, "cashBps": 5, "cpiThousandths": 14000 },
    { "year": 1940, "stocksBps": -1067, "bondsBps": 540, "cashBps": 4, "cpiThousandths": 14100 },
    { "year": 1941, "stocksBps": -1277, "bondsBps": -202, "cashBps": 13, "cpiThousandths": 15500 },
    { "year": 1942, "stocksBps": 1917, "bondsBps": 229, "cashBps": 34, "cpiThousandths": 16900 },
    { "year": 1943, "stocksBps": 2506, "bondsBps": 249, "cashBps": 38, "cpiThousandths": 17400 },
    { "year": 1944, "stocksBps": 1903, "bondsBps": 258, "cashBps": 38, "cpiThousandths": 17800 },
    { "year": 1945, "stocksBps": 3582, "bondsBps": 380, "cashBps": 38, "cpiThousandths": 18200 },
    { "year": 1946, "stocksBps": -843, "bondsBps": 313, "cashBps": 38, "cpiThousandths": 21500 },
    { "year": 1947, "stocksBps": 520, "bondsBps": 92, "cashBps": 60, "cpiThousandths": 23400 },
    { "year": 1948, "stocksBps": 570, "bondsBps": 195, "cashBps": 105, "cpiThousandths": 24100 },
    { "year": 1949, "stocksBps": 1830, "bondsBps": 466, "cashBps": 112, "cpiThousandths": 23600 },
    { "year": 1950, "stocksBps": 3081, "bondsBps": 43, "cashBps": 120, "cpiThousandths": 25000 },
    { "year": 1951, "stocksBps": 2368, "bondsBps": -30, "cashBps": 152, "cpiThousandths": 26500 },
    { "year": 1952, "stocksBps": 1815, "bondsBps": 227, "cashBps": 172, "cpiThousandths": 26700 },
    { "year": 1953, "stocksBps": -121, "bondsBps": 414, "cashBps": 189, "cpiThousandths": 26900 },
    { "year": 1954, "stocksBps": 5256, "bondsBps": 329, "cashBps": 94, "cpiThousandths": 26700 },
    { "year": 1955, "stocksBps": 3260, "bondsBps": -134, "cashBps": 172, "cpiThousandths": 26800 },
    { "year": 1956, "stocksBps": 744, "bondsBps": -226, "cashBps": 262, "cpiThousandths": 27600 },
    { "year": 1957, "stocksBps": -1046, "bondsBps": 680, "cashBps": 322, "cpiThousandths": 28400 },
    { "year": 1958, "stocksBps": 4372, "bondsBps": -210, "cashBps": 177, "cpiThousandths": 28900 },
    { "year": 1959, "stocksBps": 1206, "bondsBps": -265, "cashBps": 339, "cpiThousandths": 29400 },
    { "year": 1960, "stocksBps": 34, "bondsBps": 1164, "cashBps": 287, "cpiThousandths": 29800 },
    { "year": 1961, "stocksBps": 2664, "bondsBps": 206, "cashBps": 235, "cpiThousandths": 30000 },
    { "year": 1962, "stocksBps": -881, "bondsBps": 569, "cashBps": 277, "cpiThousandths": 30400 },
    { "year": 1963, "stocksBps": 2261, "bondsBps": 168, "cashBps": 316, "cpiThousandths": 30900 },
    { "year": 1964, "stocksBps": 1642, "bondsBps": 373, "cashBps": 355, "cpiThousandths": 31200 },
    { "year": 1965, "stocksBps": 1240, "bondsBps": 72, "cashBps": 395, "cpiThousandths": 31800 },
    { "year": 1966, "stocksBps": -997, "bondsBps": 291, "cashBps": 486, "cpiThousandths": 32900 },
    { "year": 1967, "stocksBps": 2380, "bondsBps": -158, "cashBps": 429, "cpiThousandths": 33900 },
    { "year": 1968, "stocksBps": 1081, "bondsBps": 327, "cashBps": 534, "cpiThousandths": 35500 },
    { "year": 1969, "stocksBps": -824, "bondsBps": -501, "cashBps": 667, "cpiThousandths": 37700 },
    { "year": 1970, "stocksBps": 356, "bondsBps": 1675, "cashBps": 639, "cpiThousandths": 39800 },
    { "year": 1971, "stocksBps": 1422, "bondsBps": 979, "cashBps": 433, "cpiThousandths": 41100 },
    { "year": 1972, "stocksBps": 1876, "bondsBps": 282, "cashBps": 406, "cpiThousandths": 42500 },
    { "year": 1973, "stocksBps": -1431, "bondsBps": 366, "cashBps": 704, "cpiThousandths": 46200 },
    { "year": 1974, "stocksBps": -2590, "bondsBps": 199, "cashBps": 785, "cpiThousandths": 51900 },
    { "year": 1975, "stocksBps": 3700, "bondsBps": 361, "cashBps": 579, "cpiThousandths": 55500 },
    { "year": 1976, "stocksBps": 2383, "bondsBps": 1598, "cashBps": 498, "cpiThousandths": 58200 },
    { "year": 1977, "stocksBps": -698, "bondsBps": 129, "cashBps": 526, "cpiThousandths": 62100 },
    { "year": 1978, "stocksBps": 651, "bondsBps": -78, "cashBps": 718, "cpiThousandths": 67700 },
    { "year": 1979, "stocksBps": 1852, "bondsBps": 67, "cashBps": 1005, "cpiThousandths": 76700 },
    { "year": 1980, "stocksBps": 3174, "bondsBps": -299, "cashBps": 1139, "cpiThousandths": 86300 },
    { "year": 1981, "stocksBps": -470, "bondsBps": 820, "cashBps": 1404, "cpiThousandths": 94000 },
    { "year": 1982, "stocksBps": 2042, "bondsBps": 3281, "cashBps": 1109, "cpiThousandths": 97600 },
    { "year": 1983, "stocksBps": 2234, "bondsBps": 320, "cashBps": 895, "cpiThousandths": 101300 },
    { "year": 1984, "stocksBps": 615, "bondsBps": 1373, "cashBps": 992, "cpiThousandths": 105300 },
    { "year": 1985, "stocksBps": 3124, "bondsBps": 2571, "cashBps": 772, "cpiThousandths": 109300 },
    { "year": 1986, "stocksBps": 1849, "bondsBps": 2428, "cashBps": 615, "cpiThousandths": 110500 },
    { "year": 1987, "stocksBps": 581, "bondsBps": -496, "cashBps": 596, "cpiThousandths": 115400 },
    { "year": 1988, "stocksBps": 1654, "bondsBps": 822, "cashBps": 689, "cpiThousandths": 120500 },
    { "year": 1989, "stocksBps": 3148, "bondsBps": 1769, "cashBps": 839, "cpiThousandths": 126100 },
    { "year": 1990, "stocksBps": -306, "bondsBps": 624, "cashBps": 775, "cpiThousandths": 133800 },
    { "year": 1991, "stocksBps": 3023, "bondsBps": 1500, "cashBps": 554, "cpiThousandths": 137900 },
    { "year": 1992, "stocksBps": 749, "bondsBps": 936, "cashBps": 351, "cpiThousandths": 141900 },
    { "year": 1993, "stocksBps": 997, "bondsBps": 1421, "cashBps": 307, "cpiThousandths": 145800 },
    { "year": 1994, "stocksBps": 133, "bondsBps": -804, "cashBps": 437, "cpiThousandths": 149700 },
    { "year": 1995, "stocksBps": 3720, "bondsBps": 2348, "cashBps": 566, "cpiThousandths": 153500 },
    { "year": 1996, "stocksBps": 2268, "bondsBps": 143, "cashBps": 515, "cpiThousandths": 158600 },
    { "year": 1997, "stocksBps": 3310, "bondsBps": 994, "cashBps": 520, "cpiThousandths": 161300 },
    { "year": 1998, "stocksBps": 2834, "bondsBps": 1492, "cashBps": 491, "cpiThousandths": 163900 },
    { "year": 1999, "stocksBps": 2089, "bondsBps": -825, "cashBps": 478, "cpiThousandths": 168300 },
    { "year": 2000, "stocksBps": -903, "bondsBps": 1666, "cashBps": 600, "cpiThousandths": 174000 },
    { "year": 2001, "stocksBps": -1185, "bondsBps": 557, "cashBps": 348, "cpiThousandths": 176700 },
    {
      "year": 2002,
      "stocksBps": -2197,
      "bondsBps": 1512,
      "cashBps": 164,
      "cpiThousandths": 180900
    },
    { "year": 2003, "stocksBps": 2836, "bondsBps": 38, "cashBps": 103, "cpiThousandths": 184300 },
    { "year": 2004, "stocksBps": 1074, "bondsBps": 449, "cashBps": 140, "cpiThousandths": 190300 },
    { "year": 2005, "stocksBps": 483, "bondsBps": 287, "cashBps": 322, "cpiThousandths": 196800 },
    { "year": 2006, "stocksBps": 1561, "bondsBps": 196, "cashBps": 485, "cpiThousandths": 201800 },
    { "year": 2007, "stocksBps": 548, "bondsBps": 1021, "cashBps": 448, "cpiThousandths": 210036 },
    {
      "year": 2008,
      "stocksBps": -3655,
      "bondsBps": 2010,
      "cashBps": 140,
      "cpiThousandths": 210228
    },
    { "year": 2009, "stocksBps": 2594, "bondsBps": -1112, "cashBps": 15, "cpiThousandths": 215949 },
    { "year": 2010, "stocksBps": 1482, "bondsBps": 846, "cashBps": 14, "cpiThousandths": 219179 },
    { "year": 2011, "stocksBps": 210, "bondsBps": 1604, "cashBps": 5, "cpiThousandths": 225672 },
    { "year": 2012, "stocksBps": 1589, "bondsBps": 297, "cashBps": 9, "cpiThousandths": 229601 },
    { "year": 2013, "stocksBps": 3215, "bondsBps": -910, "cashBps": 6, "cpiThousandths": 233049 },
    { "year": 2014, "stocksBps": 1352, "bondsBps": 1075, "cashBps": 3, "cpiThousandths": 234812 },
    { "year": 2015, "stocksBps": 138, "bondsBps": 128, "cashBps": 5, "cpiThousandths": 236525 },
    { "year": 2016, "stocksBps": 1177, "bondsBps": 69, "cashBps": 32, "cpiThousandths": 241432 },
    { "year": 2017, "stocksBps": 2161, "bondsBps": 280, "cashBps": 95, "cpiThousandths": 246524 },
    { "year": 2018, "stocksBps": -423, "bondsBps": -2, "cashBps": 197, "cpiThousandths": 251233 },
    { "year": 2019, "stocksBps": 3121, "bondsBps": 964, "cashBps": 211, "cpiThousandths": 256974 },
    { "year": 2020, "stocksBps": 1802, "bondsBps": 1133, "cashBps": 36, "cpiThousandths": 260474 },
    { "year": 2021, "stocksBps": 2847, "bondsBps": -442, "cashBps": 4, "cpiThousandths": 278802 },
    {
      "year": 2022,
      "stocksBps": -1804,
      "bondsBps": -1783,
      "cashBps": 209,
      "cpiThousandths": 296797
    },
    { "year": 2023, "stocksBps": 2606, "bondsBps": 388, "cashBps": 528, "cpiThousandths": 306746 },
    { "year": 2024, "stocksBps": 2488, "bondsBps": -164, "cashBps": 518, "cpiThousandths": 315605 },
    { "year": 2025, "stocksBps": 1778, "bondsBps": 780, "cashBps": 421, "cpiThousandths": 324054 }
  ]
}
```

## Appendix B: reference script

Python 3, standard library only. It shares no code with the TypeScript engine. In the dataset it takes, `base` is `baseCpi.cpiThousandths` and each year has `stocks`, `bonds`, `cash` and `cpi`. Accounts are `bal`, `c` (contribution), `al` (allocation), `pay` and `tiers`.

```python
import json, math, sys

def rnd(x):                                   # half away from zero (ADR 0015); x >= 0 or a loss
    return int(math.copysign(math.floor(abs(x) + 0.5), x)) if x else 0
def root12(x):                                # x ** (1/12) from + * / and sqrt only
    a = math.sqrt(math.sqrt(x)); y = 1.0
    for _ in range(10): y = (2 * y + a / (y * y)) / 3
    return y
def index(bps, months):                       # price or contribution level after `months` months
    f = (10000 + bps) / 10000; m = root12(f); r = 1.0
    for _ in range(months // 12): r *= f
    for _ in range(months % 12): r *= m
    return r
def rng(seed):                                # mulberry32
    s = seed; M = 0xffffffff
    def f():
        nonlocal s
        s = (s + 0x6D2B79F5) & M
        t = ((s ^ (s >> 15)) * (s | 1)) & M
        t = ((t + (((t ^ (t >> 7)) * (t | 61)) & M)) & M) ^ t
        return (t ^ (t >> 14)) / 4294967296
    return f
def sample(r, n, block):                      # always 50 years, whatever the Horizon
    seq = []
    while len(seq) < 50:
        s = math.floor(r() * n); seq += [(s + k) % n for k in range(block)]
    return seq[:50]
def factor(prev, y, al, infl):                # one month's nominal growth factor
    g = lambda bps: ((10000 + bps) * prev) / (10000 * y["cpi"])
    real = (al[0] * g(y["stocks"]) + al[1] * g(y["bonds"]) + al[2] * g(y["cash"])) / 10000
    return root12(real * ((10000 + infl) / 10000))
def match(c, pay, tiers):                     # exact integers: tiers are (matchRateBps, payShareBps)
    num, left = 0, c * 10000
    for rate, share in tiers:
        part = min(left, pay * share); num += part * rate; left -= part
    return (2 * num + 10**8) // (2 * 10**8)
def band(xs):                                 # nearest rank
    xs = sorted(xs); return [xs[-(-p * len(xs) // 100) - 1] for p in (10, 50, 90)]
def simulate(data, accts, horizon, seed, infl=300, growth=None, runs=1000, block=5):
    growth = infl if growth is None else growth
    r = rng(seed); ys = data["years"]
    prev = [data["base"]] + [y["cpi"] for y in ys]
    seqs = [sample(r, len(ys), block) for _ in range(runs)]
    fac = [[factor(prev[i], y, a["al"], infl) for i, y in enumerate(ys)] for a in accts]
    bal = [[a["bal"]] * runs for a in accts]
    cum = [[0, 0, 0, 0] for _ in accts]; out = []   # nominal contribution, match; then today's dollars
    for p in range(horizon):
        up, down = index(growth, p), index(infl, p + 1); flow = []
        for k, a in enumerate(accts):
            c = rnd(a["c"] * up); m = match(c, rnd(a.get("pay", 0) * up), a.get("tiers", []))
            flow.append(c + m)
            for i, v in enumerate((c, m, rnd(c / down), rnd(m / down))): cum[k][i] += v
        for j in range(runs):
            y = seqs[j][p // 12]
            for k in range(len(accts)):
                b = bal[k][j]; bal[k][j] = b + rnd(b * (fac[k][y] - 1)) + flow[k]
        nom = [band(b) for b in bal] + [band([sum(v) for v in zip(*bal)])]
        out.append(dict(period=p, nominal=nom, today=[[rnd(v / down) for v in b] for b in nom],
                        cum=[list(c) for c in cum] + [[sum(v) for v in zip(*cum)]]))
    return seqs, out                          # lists are per Account, then the total last
```
