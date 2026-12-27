# 007. Plan

## Approach

Engine first, then the worker, then the screen, so `pnpm check` stays green throughout:

1. Glossary and draft ADR.
2. The new Assumption, its link rule, and what removing that Account does.
3. The engine from the inside out: Horizon, SpareCash, Accounts with a cash flow, Debts and Assets, then the whole Projection.
4. The worker and its client.
5. Pure functions that turn a Projection into points and sentences, then the components, then the Assumptions sheet.
6. The e2e journey, with the real worker.

**One rule for all cash.** SpareCash is computed for every Period from the same parts as the FlowGraph. A payoff needs no special case: the payment is gone from the DebtSchedule, so SpareCash rises. A Shortfall is the same number below 0.

**The SpareCashAccount may go below 0 inside the simulation.** Its positive part is the Account, its negative part is the UncoveredShortfall. That one signed number gives draining, owing and paying back, per MarketPath, without extra state.

**Only the Accounts are random.** Debts and Assets are the same in every run, so they shift the Net worth Band and don't change its shape.

## Schemas (src/schemas)

**`profile.ts`**: `AssumptionsSchema` gets one optional field. No default, because a missing field means "automatic":

```ts
/** The Account that SpareCash goes to. Missing means automatic (ADR 0023). */
spareCashAccountId: ItemIdSchema.optional(),
```

`findBrokenLinks` checks that the Account exists: "Spare cash goes to an account that does not exist.", path `['assumptions', 'spareCashAccountId']`. It doesn't check the type (EC-10).

**`growth.ts`**: `SignedBandSchema`, a Band whose values may be negative. `BandSchema` doesn't change. `SeedSchema` is taken out of `GrowthSimulationInputSchema`, so both inputs share it.

**`projection.ts`** (new):

```ts
ProjectionInputSchema = z.object({
  profile: FinancialProfileSchema,
  horizonPeriods: HorizonSchema,
  seed: SeedSchema,
});

ProjectionRowSchema = z.object({
  period: PeriodSchema,
  netWorth: SignedBandSchema,
  accounts: BandSchema, // all Accounts together, never below 0
  uncoveredShortfall: BandSchema,
  assets: NonNegativeCentsSchema,
  debts: NonNegativeCentsSchema,
  cumulativeInterest: NonNegativeCentsSchema,
});

/** `inBothViews(x)` = z.object({ todaysDollars: x, nominal: x }) */
ProjectionSchema = z.object({
  startingNetWorth: CentsSchema,
  /** SpareCash in Period 0: Unallocated minus Shortfall. */
  firstSpareCash: CentsSchema,
  /** `null` is the simulated cash savings pot. */
  spareCashAccountId: ItemIdSchema.nullable(),
  rows: inBothViews(z.array(ProjectionRowSchema)),
  accounts: z.array(z.object({ accountId: ItemIdSchema.nullable(), series: GrowthSeriesSchema })),
  equity: z.array(
    z.object({
      assetId: ItemIdSchema,
      start: CentsSchema,
      series: inBothViews(z.array(CentsSchema)),
    }),
  ),
  debts: z.array(
    z.object({
      debtId: ItemIdSchema,
      periodsToPayoff: z.int().min(0).max(600).nullable(),
      totalInterest: inBothViews(NonNegativeCentsSchema),
    }),
  ),
});
```

All types come from `z.infer`. The rows of an Account are the GrowthRows that the growth engine already returns. Their contributions don't include SpareCash.

## Engine (src/engine)

```ts
// startMonth/addMonths.ts
/** The month `months` after a YYYY-MM month. Works on the digits, like monthsBetween. */
addMonths(month: string, months: number): string;

// scenario/projectionHorizon.ts
/** Periods until December of the target year, at most 600. `null` when that year has passed. */
projectionHorizon(startMonth: string, birthYear: number, targetAge: number): number | null;

// scenario/spareCashAccount.ts
/** The Account that SpareCash goes to, or `null` for the simulated pot. */
spareCashAccount(profile: FinancialProfile): ProfileAccount | null;
isSpareCashType(type: AccountType): boolean; // savings or brokerage

// scenario/spareCash.ts
/** SpareCash in every Period, in Nominal Cents. May be negative. */
spareCash(profile, table: TaxYearTable, schedules: readonly DebtSchedule[], horizonPeriods): Cents[];

// growth/simulateAccounts.ts: the loop that is in simulateGrowth.ts today
/** One signed Nominal amount per Period, for one Account. */
interface CashFlow { accountIndex: number; amounts: readonly Cents[] }
simulateAccounts(input: GrowthSimulationInput, dataset, cashFlow?: CashFlow): {
  projection: GrowthProjection;
  net: SignedBand[];              // Accounts − UncoveredShortfall, Nominal, per Period
  uncoveredShortfall: Band[];     // Nominal, per Period
};

// scenario/projectBaseline.ts
projectBaseline(input: ProjectionInput, table: TaxYearTable, dataset: HistoricalReturns): Projection;
```

`simulateGrowth(input, dataset)` becomes `simulateAccounts(input, dataset).projection`. Its golden cases are the safety net for the move (AC-14).

**Horizon**, with Start month (y, m): H = 12 × (birthYear + targetAge − y) + 13 − m. `null` when H ≤ 0, else min(H, 600).

**SpareCash in Period p**, with `pay = growthIndex(contributionGrowthBps ?? inflationBps, p)` and `prices = growthIndex(inflationBps, p)`:

```
  roundCents(takeHomePay × pay)                takeHomePay = estimateTaxes(toTaxInput(profile)).takeHomePay
+ roundCents(sum of OtherIncomes × prices)
− roundCents(sum of Expenses × prices)
− Σ payment of row p of each DebtSchedule      0 after the payoff
− Σ roundCents(contribution × pay)             each Account with preTaxKind(account) === null
```

Both indexes are exactly 1 at Period 0, so AC-2 holds to the cent. PreTaxDeductions and taxes are inside Take-home pay.

**Accounts in Period p**, per run: `balance += roundCents(balance × rate)` only if the balance is above 0, then `+ contribution + EmployerMatch`, then `+ SpareCash` for the SpareCashAccount. An Account shows max(0, balance). UncoveredShortfall is max(0, −balance). The Bands of an Account, of all Accounts, of `net` and of the UncoveredShortfall are each taken over the runs.

**The simulated pot** is one more `savings` Account at the end of the list: balance 0, no contribution, 100% cash. `projectBaseline` builds it after parsing, so a profile with 20 Accounts can have it too (EC-12).

**The Projection in Period p**, with `level = growthIndex(inflationBps, p + 1)` as in ADR 0019:

- Asset, Nominal: `roundCents(marketValue × level)`. In Today's dollars it is the entered value.
- Net worth, Nominal: each value of `net` + Assets − remaining Debt balances.
- Equity, Nominal: the Asset's Nominal value − the linked Debt's remaining balance.
- Every other amount in Today's dollars: `roundCents(nominal / level)`, from the rounded Nominal amount. Interest is deflated per Debt and Period, then added.
- DebtSchedules always run over 600 Periods, so payoff and total interest don't depend on the Horizon.

**Rounding:** one `roundCents()` per money amount per Period (ADRs 0018 and 0019). Parts in Today's dollars can differ from their total by a cent or two, which whole dollars hide.

## Persistence (src/db)

No migration and no new version (decided by the user, ADR 0023). `PROFILE_SCHEMA_VERSION` stays 2.

- `removeFromProfile.ts`: `removeAccount` also drops `spareCashAccountId` when it points to that Account.
- Reading, saving and Backups need no change. A test shows that a version 2 Backup without the field is still read as before.

## Workers

```ts
// src/workers/runProjection.ts: plain function, tested without a worker
type ProjectionResult = { ok: true; projection: Projection } | { ok: false; reason: 'too-large' };
runProjection(input: unknown): ProjectionResult; // parses, then projectBaseline with taxYear2026 and historicalReturns

// src/workers/projection.worker.ts
Comlink.expose({ runProjection });

// src/workers/projectionClient.ts
/** Starts one worker for one Projection. It stops when it is done or cancelled. */
startProjection(input: ProjectionInput): { result: Promise<ProjectionResult>; cancel: () => void };
```

- **One worker per run.** Cancelling terminates it, so nothing old can arrive later (AC-15), and a phone doesn't finish work that nobody needs.
- A `RangeError` becomes `too-large`. An `error` event of the worker rejects the promise (EC-14).
- The dataset is part of the worker's own bundle. Only the profile is passed, inside the browser.
- `new Worker(new URL('./projection.worker.ts', import.meta.url), { type: 'module' })` works with the current `vite.config.ts` (`worker.format: 'es'`).
- Measured on the existing `simulateGrowth`, on a development Mac: 4 Accounts over 325 Periods take 0.17 s, and 20 Accounts over 600 Periods 1.2 s. Copying the result takes 4 to 28 ms. Phones are slower.

## UI (src/features, src/ui)

**Route** (`src/app/App.tsx`): `/projection` → `ProjectionScreen`, up to 768px wide.

**State** (ADR 0008): `src/features/projections/projectionStore.ts` (Zustand) holds the view (`todaysDollars` or `nominal`) and whether the Assumptions sheet is open. The Projection itself lives in the `useProjection` hook, and nothing of it is stored.

**`useProjection(input)`** starts a run when the input changes and cancels it on cleanup. It returns the last result together with the profile it belongs to, plus `status: 'estimating' | 'ready' | 'updating' | 'too-large' | 'failed'` and `retry` (EC-15).

**Layout at 375px** (343px of content):

```
Finxo
Your future if nothing changes
See your month      Your numbers
An estimate, not a promise. It is based on ...
[ Today's dollars | Nominal ]

Net worth
Today                          $171,000
By the end of 2053, the year you turn 67
 Pessimistic                 $1,956,514
 Median                      $2,494,292
 Optimistic                  $3,402,716
 [ chart: Band area, median line ]
 > Show as a table
This assumes the $3,234.03 a month you haven't assigned is
saved in Cash savings (simulated). If you spend it, add it
as an expense.
What it is made of: Accounts, Assets, Debts

Debts
 Home loan      Paid off in November 2056
                Estimated interest until then: $169,498
 ...
Equity
 Home           $125,000 today, $307,749 by the end of 2053
 [ line chart ]  > Show as a table
Accounts
 401(k)         $376,007 / $736,766 / $1,464,359
Assumptions                          Change
 ...
```

**Components in `src/features/projections/`**

| File                                                                                             | Content                                                                           |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `ProjectionScreen.tsx`                                                                           | Loading, missing, invalid, birth year form, reached target age, or the Projection |
| `useProjection.ts`, `projectionStore.ts`                                                         | See above                                                                         |
| `chartPoints.ts`                                                                                 | Projection → the points of AC-23, each with its month, year and age               |
| `projectionText.ts`                                                                              | The sentences that depend on data: Horizon, SpareCash, Shortfall, payoffs         |
| `ViewToggle.tsx`                                                                                 | Two native radio buttons in a `<fieldset>`                                        |
| `NetWorthSection.tsx`, `DebtsSection.tsx`, `EquitySection.tsx`, `AccountsSection.tsx`            | The four sections                                                                 |
| `BandChart.tsx`, `EquityChart.tsx`, `PointsTable.tsx`                                            | Recharts, and the table in a native `<details>`                                   |
| `AssumptionsSection.tsx`, `AssumptionsForm.tsx`, `BirthYearForm.tsx`, `assumptionsFormSchema.ts` | The list, the two forms and their schema                                          |

**Charts:** Recharts `ComposedChart` with a range `Area` (`[p10, p90]`) and a `Line` for the median. The width comes from `useElementWidth`, not from `ResponsiveContainer`, so tests have a size. The chart is hidden from screen readers, and the table is its accessible version. Colors come from the tokens in `index.css`. The Band and the median differ by shape, not only by color.

**Forms:** `assumptionsFormSchema.ts` has the pair item → form values and back, tested by a round trip as in spec 006. Saving goes through `saveEdit()`, writes only changed fields, and uses the sheet with `confirmClose`.

**Shared:** `src/lib/format.ts` gets `formatWholeDollars` ("$1,956,514") and `formatCompactDollars` ("$2M", for axes only), both with `Intl` from the exact string of `centsToDollarString`. `removalEffects.ts` gets the sentence of AC-27. `StaleBalances` and `ItemSheets` are reused for EC-18.

## Files to touch

| Path                                                                                              | New/Modify | Why                                  | Protected?                    |
| ------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------ | ----------------------------- |
| `docs/product.md`                                                                                 | Modify     | Glossary, two open questions         | No                            |
| `docs/decisions/0023-baseline-projection-model.md`                                                | New        | Draft ADR                            | New Proposed ADRs are allowed |
| `src/schemas/profile.ts`, `src/schemas/growth.ts`                                                 | Modify     | The new Assumption, SignedBand, seed | No                            |
| `src/schemas/projection.ts`                                                                       | New        | Input and result                     | No                            |
| `src/schemas/__fixtures__/profileArbitrary.ts`                                                    | Modify     | Generate the new field               | No                            |
| `src/engine/startMonth/addMonths.ts`                                                              | New        | Payoff months                        | No                            |
| `src/engine/growth/simulateAccounts.ts`                                                           | New        | The loop, with a cash flow           | No                            |
| `src/engine/growth/simulateGrowth.ts`                                                             | Modify     | Calls the loop                       | No                            |
| `src/engine/scenario/*`                                                                           | New        | The Projection                       | No                            |
| `src/engine/__fixtures__/projections.ts`                                                          | New        | Golden cases                         | New fixtures are allowed      |
| `src/db/removeFromProfile.ts`                                                                     | Modify     | Drop the link                        | No                            |
| `src/workers/runProjection.ts`, `projection.worker.ts`, `projectionClient.ts`                     | New        | The worker                           | No                            |
| `src/lib/format.ts`                                                                               | Modify     | Whole and compact dollars            | No                            |
| `src/features/projections/*`                                                                      | New        | The screen                           | No                            |
| `src/features/items/removalEffects.ts`                                                            | Modify     | Say where SpareCash goes             | No                            |
| `src/features/sankey/SankeyScreen.tsx`, `src/features/items/NumbersScreen.tsx`, `src/app/App.tsx` | Modify     | Links and route                      | No                            |
| `tests/e2e/projection.spec.ts`                                                                    | New        | The journey                          | No                            |

## Tests

**Golden cases** in `src/engine/__fixtures__/projections.ts`, written once, because the guard hook protects the file as soon as it exists. Reference: the Python script in the appendix, which shares no code with the engine. It was checked against approved values: the 401(k) and Roth IRA of growth G9 match at Periods 0, 119 and 359, and debts G1 and G10 match in interest and payoff. Take-home pay is the approved 583,313 of FlowGraph F1 and 419,917 of `starterProfile` (269,867 Unallocated + 150,050 housing). P2, P3 and P4 can also be checked by hand.

| ID  | Dataset       | Profile                                                                                                                                                                                                                                                                                                                                                                                        | Horizon |
| --- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| P1  | `bundled`     | `sampleProfile`, seed 1                                                                                                                                                                                                                                                                                                                                                                        | 325     |
| P2  | `zeroReturns` | `starterProfile`, birth year 1986, inflation 0, 100 runs, seed 1                                                                                                                                                                                                                                                                                                                               | 325     |
| P3  | `zeroReturns` | P2 with birth year 1992, target age 35, an auto loan (1,200,000, 0%, 12 months), a `savings` Account (500,000, all cash) and a car (2,000,000) linked to the loan                                                                                                                                                                                                                              | 13      |
| P4  | `zeroReturns` | P2 with birth year 1993, target age 35, housing 350,000, the same loan, and a `savings` Account (200,000, all cash)                                                                                                                                                                                                                                                                            | 25      |
| P5  | `varying`     | `starterProfile`, birth year 1969, housing 300,000, inflation 250, ContributionGrowth 400, 100 runs, blocks of 3 years, seed 42. The mortgage and card of `sampleProfile`. A home (30,000,000) linked to the mortgage. `savings` (100,000, all cash), `brokerage` (150,000, contribution 10,000, all stocks, chosen as SpareCashAccount), `roth-ira` (1,000,000, contribution 5,000, 60/30/10) | 121     |

`zeroReturns` and `varying` are the synthetic datasets of `growth.ts`. P1 needs the bundled data, which the engine can't import (ADR 0014), so its test lives in `src/workers/`.

**P1.** Starting Net worth 17,100,000. The pot is the last Account.

| Period | SpareCash | Net worth, Nominal                      | Net worth, Today's dollars              | Accounts, Nominal                       | Accounts, Today's dollars               |
| ------ | --------- | --------------------------------------- | --------------------------------------- | --------------------------------------- | --------------------------------------- |
| 0      | 323,403   | 17,597,736 / 17,663,172 / 17,695,278    | 17,554,442 / 17,619,717 / 17,651,744    | 3,688,233 / 3,753,669 / 3,785,775       | 3,679,159 / 3,744,434 / 3,776,461       |
| 12     | 338,856   | 23,820,465 / 24,684,552 / 25,246,992    | 23,069,769 / 23,906,624 / 24,451,339    | 8,576,356 / 9,440,443 / 10,002,883      | 8,306,074 / 9,142,930 / 9,687,645       |
| 119    | 489,972   | 102,060,078 / 115,326,881 / 130,769,522 | 75,942,283 / 85,814,030 / 97,304,806    | 72,850,596 / 86,117,399 / 101,560,040   | 54,207,685 / 64,079,433 / 75,570,208    |
| 324    | 898,136   | 435,670,054 / 555,420,776 / 757,705,624 | 195,651,361 / 249,429,195 / 340,271,578 | 363,133,384 / 482,884,106 / 685,168,954 | 163,076,485 / 216,854,318 / 307,696,701 |

| Period | Assets, Nominal | Debts, Nominal / Today's | Home Equity, Nominal / Today's | Cumulative interest, Nominal / Today's | Pot, Nominal                            |
| ------ | --------------- | ------------------------ | ------------------------------ | -------------------------------------- | --------------------------------------- |
| 0      | 34,384,593      | 20,475,090 / 20,424,717  | 12,600,064 / 12,569,065        | 110,000 / 109,729                      | 323,403 / 323,403 / 323,403             |
| 12     | 35,416,130      | 20,172,021 / 19,536,305  | 13,824,297 / 13,388,628        | 1,414,570 / 1,390,531                  | 4,298,224 / 4,379,602 / 4,452,838       |
| 119    | 46,096,331      | 16,886,849 / 12,565,402  | 26,940,122 / 20,045,981        | 11,826,974 / 10,285,438                | 49,181,392 / 56,569,282 / 64,617,182    |
| 324    | 76,378,118      | 3,841,448 / 1,725,123    | 68,528,489 / 30,774,877        | 23,700,892 / 17,544,851                | 225,821,141 / 281,060,602 / 351,429,513 |

At Period 324 the other Accounts are, in Today's dollars: 401(k) 37,600,738 / 73,676,629 / 146,435,914, HSA 4,291,939 / 5,408,066 / 6,864,454, Roth IRA 5,234,553 / 8,820,384 / 15,297,755. The UncoveredShortfall is always 0. Payoffs: home loan 360 Periods with interest 23,167,704 / 16,949,776, card 234 Periods with 888,694 / 749,915 (Nominal / Today's dollars).

**P2–P4.** Every percentile is the same, and both views are equal.

| Case | Start      | Period | SpareCash | Account    | UncoveredShortfall | Debts     | Equity    | Net worth  |
| ---- | ---------- | ------ | --------- | ---------- | ------------------ | --------- | --------- | ---------- |
| P2   | 0          | 0      | 269,867   | 269,867    | 0                  | 0         | none      | 269,867    |
| P2   |            | 324    | 269,867   | 87,706,775 | 0                  | 0         | none      | 87,706,775 |
| P3   | 1,300,000  | 0      | 169,867   | 669,867    | 0                  | 1,100,000 | 900,000   | 1,569,867  |
| P3   |            | 11     | 169,867   | 2,538,404  | 0                  | 0         | 2,000,000 | 4,538,404  |
| P3   |            | 12     | 269,867   | 2,808,271  | 0                  | 0         | 2,000,000 | 4,808,271  |
| P4   | −1,000,000 | 0      | −30,083   | 169,917    | 0                  | 1,100,000 | none      | −930,083   |
| P4   |            | 5      | −30,083   | 19,502     | 0                  | 600,000   | none      | −580,498   |
| P4   |            | 6      | −30,083   | 0          | 10,581             | 500,000   | none      | −510,581   |
| P4   |            | 11     | −30,083   | 0          | 160,996            | 0         | none      | −160,996   |
| P4   |            | 14     | 69,917    | 48,755     | 0                  | 0         | none      | 48,755     |
| P4   |            | 24     | 69,917    | 747,925    | 0                  | 0         | none      | 747,925    |

**P5.** Starting Net worth 10,750,000. The UncoveredShortfall is above 0 for the first time in Period 8 (p90) and Period 9 (p50).

| Period | SpareCash | Net worth, Nominal                   | Net worth, Today's dollars           | Brokerage, Nominal                | UncoveredShortfall, Nominal / Today's   |
| ------ | --------- | ------------------------------------ | ------------------------------------ | --------------------------------- | --------------------------------------- |
| 0      | −29,993   | 10,808,440 / 10,825,681 / 10,834,649 | 10,786,222 / 10,803,428 / 10,812,377 | 126,616 / 130,623 / 132,343       | 0 / 0 / 0                               |
| 34     | 201       | 13,895,857 / 13,986,513 / 14,145,675 | 12,930,264 / 13,014,621 / 13,162,723 | 0 / 0 / 4,572                     | 0 / 4,657 / 21,740 · 0 / 4,333 / 20,229 |
| 59     | 24,111    | 16,904,685 / 17,229,572 / 17,450,208 | 14,941,278 / 15,228,431 / 15,423,441 | 501,688 / 598,429 / 652,918       | 0 / 0 / 0                               |
| 120    | 90,951    | 27,729,985 / 28,997,163 / 30,229,512 | 21,618,090 / 22,605,973 / 23,566,703 | 4,186,312 / 5,199,884 / 6,023,381 | 0 / 0 / 0                               |

All Accounts at Period 120, Nominal: 6,097,474 / 7,364,652 / 8,597,001. Home Equity at Period 120: 21,780,703 Nominal, 16,980,074 in Today's dollars. Total interest in Today's dollars: 17,789,184 and 770,211.

The script prints every value of both views for these Periods. The fixture holds all of them.

**Months:** `addMonths('2026-12', n)`: 0 → 2026-12, 1 → 2027-01, 11 → 2027-11, 233 → 2046-05, 359 → 2056-11, 599 → 2076-11. A payoff after N Periods is in month `addMonths(startMonth, N − 1)`.

**Property tests (fast-check)**, with 100 runs and short Horizons to keep the suite fast:

- SpareCash in Period 0 = Unallocated − Shortfall, for every profile (AC-2).
- With 0% returns and no inflation, Net worth changes by exactly what comes in minus what goes out: Take-home pay + OtherIncomes + PreTaxDeductions into Accounts + EmployerMatch − Expenses − interest, added over all Periods. No money appears or disappears.
- p10 ≤ p50 ≤ p90 for every Band, and no Account is below 0.
- A shorter Horizon gives the first rows of a longer one, and Accounts other than the SpareCashAccount equal `simulateGrowth` (AC-13).
- `simulateAccounts` with a cash flow of zeros equals `simulateGrowth`.
- Assets in Today's dollars are constant. Nothing is mutated, and every result parses with `ProjectionSchema`.
- `monthsBetween(m, addMonths(m, n)) = n`.

**Component tests** replace `startProjection` with a function that runs `runProjection` directly. They check text, tables and forms, not SVG shapes. **E2e** uses the real worker, also in WebKit.

## ADR impact

Draft for `docs/decisions/0023-baseline-projection-model.md`:

```md
# 0023. Baseline Projection: spare cash, Shortfalls and flat Assets

- Status: Proposed
- Date: 2026-12-27

## Context

The tax, debt and growth engines each project one part of a FinancialProfile. A Baseline needs them combined into Net worth until the target age. Open points: what happens to money that isn't assigned, to the payment of a Debt that is paid off, and to a Shortfall; how pay, taxes, Expenses and Assets develop; and whether Social Security counts (product.md §7).

## Decision

- **SpareCash** is Take-home pay minus Expenses, Debt payments and contributions, per Period. Period 0 equals the FlowGraph. A paid-off Debt raises it without a special rule.
- **It goes to one Account**: a `savings` or `brokerage` Account the user picks, else the first `savings` Account, else a simulated cash pot. Other types have yearly limits that spare cash would break.
- **A Shortfall drains that Account.** After that it adds up as an UncoveredShortfall, without interest, which lowers Net worth and is paid back first. It is tracked per MarketPath.
- **Growth over time:** Take-home pay and contributions rise with ContributionGrowth, so taxes stay the same share of pay. Expenses and OtherIncomes rise with inflation. Debt payments are fixed in Nominal.
- **Assets stay flat in Today's dollars.** Social Security is left out. Both are listed in the Assumptions.
- **The Horizon** ends in December of the target year, because only the birth year is known.
- **Net worth** is a Band over each run's own total. Equity and Debts are single numbers, because no market return is involved.
- **One worker per run**, with a fixed seed. Cancelling terminates it.
- **Optional fields need no migration.** A new optional field whose absence means the default changes neither the Dexie version nor the Backup version. This refines ADR 0020.

## Alternatives considered

- **Leaving Unallocated money out:** cautious, but a paid-off mortgage would then change nothing.
- **Ignoring a Shortfall, or only warning:** simpler, but Net worth would rise for someone who overspends.
- **Turning a Shortfall into card debt:** realistic, but invents an APR the user never entered.
- **Recalculating taxes every year:** more accurate when pay outgrows inflation, but TaxOverrides would need their own rule.
- **Depreciation and appreciation rates:** more realistic per Asset, but more inputs and more false precision.
- **A Dexie version 3:** the strict reading of ADR 0020, but a migration that changes nothing.

## Consequences

- Net worth is optimistic for users who spend their Unallocated money, so the screen names the amount.
- An UncoveredShortfall is too low, because real borrowing costs interest. The UI says so.
- A tab that still runs an older version of the app drops the new field when it saves.
- Scenarios can reuse the same function with changed inputs and the same seed.
- Revisit for withdrawals after the target age, Social Security, or Asset growth rates.
```

It supersedes nothing. ADR 0017 left the indexing of brackets open, and this answers it for Projections.

## Approvals needed

- None before `/build`. No protected file is modified: the fixture and the ADR are new files, which ADR 0016 allows.
- After the build: your decision on ADR 0023 (Proposed → Accepted or Rejected).
- If a golden value turns out wrong after the fixture exists, changing it needs approval.

## Risks and open follow-ups

- **Rosy pictures from rough profiles.** After quick start, most of the pay counts as saved. The line of AC-24 is the only protection, so it sits right under the chart. Watch whether users understand it.
- **Slow phones.** A profile at every cap could take several seconds. The screen stays usable and says "Estimating…". The number of runs is the lever if this becomes a problem.
- **Recharts and small screens.** Axis labels at 320px need a check in a real browser.
- **Follow-ups:** the Scenario and Comparison engine, the fast median path for dragging, Insights, IRS limit hints, and the time after the target age.

## Appendix: reference script (copied into the fixture header by Task 5)

Run with `python3 -I projection_reference.py src/data/historicalReturns.json`. It uses only the standard library.

```python
# Independent reference for spec 007. It shares no code with the TypeScript engine.
# rnd, root12, index, rng, sample, factor, match and band: the approved script of spec 003.
# frnd, the annuity payment and the payment rules: the approved script of spec 002.
import json, math, sys
from fractions import Fraction as F

def rnd(x):
    return int(math.copysign(math.floor(abs(x) + 0.5), x)) if x else 0
def frnd(x):
    fl = math.floor(x); return fl + 1 if x - fl >= F(1, 2) else fl
def root12(x):
    a = math.sqrt(math.sqrt(x)); y = 1.0
    for _ in range(10): y = (2 * y + a / (y * y)) / 3
    return y
def index(bps, months):
    f = (10000 + bps) / 10000; m = root12(f); r = 1.0
    for _ in range(months // 12): r *= f
    for _ in range(months % 12): r *= m
    return r
def rng(seed):
    s = seed; M = 0xffffffff
    def f():
        nonlocal s
        s = (s + 0x6D2B79F5) & M
        t = ((s ^ (s >> 15)) * (s | 1)) & M
        t = ((t + (((t ^ (t >> 7)) * (t | 61)) & M)) & M) ^ t
        return (t ^ (t >> 14)) / 4294967296
    return f
def sample(r, n, block):
    seq = []
    while len(seq) < 50:
        s = math.floor(r() * n); seq += [(s + k) % n for k in range(block)]
    return seq[:50]
def factor(prev, y, al, infl):
    g = lambda bps: ((10000 + bps) * prev) / (10000 * y["cpi"])
    real = (al[0] * g(y["stocks"]) + al[1] * g(y["bonds"]) + al[2] * g(y["cash"])) / 10000
    return root12(real * ((10000 + infl) / 10000))
def match(c, pay, tiers):
    num, left = 0, c * 10000
    for rate, share in tiers:
        part = min(left, pay * share); num += part * rate; left -= part
    return (2 * num + 10**8) // (2 * 10**8)
def band(xs):
    xs = sorted(xs); return [xs[-(-p * len(xs) // 100) - 1] for p in (10, 50, 90)]

def debt_rows(d):                                 # (interest, payment, end balance) until payoff
    b, apr = d["bal"], d["apr"]; kind, val = d["pay"]; rows = []
    if kind == "term":
        g = (1 + F(apr, 120000)) ** val
        sched = frnd(F(b, val)) if apr == 0 else frnd(b * F(apr, 120000) * g / (g - 1))
    for p in range(600):
        if b == 0: break
        i = frnd(F(b * apr, 120000)); owed = b + i
        if kind == "term": pay = owed if p == val - 1 else sched
        elif kind == "payment": pay = val
        else:
            pay = max(2500, i + frnd(F(b, 100)))
            if kind == "fixed": pay = max(pay, val)
        pay = min(pay, owed); b = owed - pay; rows.append((i, pay, b))
    return rows

def project(data, pr, horizon, seed, infl, growth, runs, block):
    accts = [dict(a) for a in pr["accounts"]]; dest = pr["dest"]
    if dest is None:                              # the simulated cash savings pot
        accts.append(dict(bal=0, c=0, al=(0, 0, 10000))); dest = len(accts) - 1
    r = rng(seed); ys = data["years"]; prev = [data["base"]] + [y["cpi"] for y in ys]
    seqs = [sample(r, len(ys), block) for _ in range(runs)]
    fac = [[factor(prev[i], y, a["al"], infl) for i, y in enumerate(ys)] for a in accts]
    bal = [[a["bal"]] * runs for a in accts]; sch = [debt_rows(d) for d in pr["debts"]]
    ci = [0, 0]; out = []
    for p in range(horizon):
        up, exp, lvl = index(growth, p), index(infl, p), index(infl, p + 1)
        real = lambda v: rnd(v / lvl)
        cs = [rnd(a["c"] * up) for a in accts]
        paid = sum(s[p][1] if p < len(s) else 0 for s in sch)
        spare = (rnd(pr["take"] * up) + rnd(pr["other"] * exp) - rnd(pr["expenses"] * exp) - paid
                 - sum(c for c, a in zip(cs, accts) if not a.get("pretax")))
        flow = [c + match(c, rnd(a.get("pay", 0) * up), a.get("tiers", [])) for c, a in zip(cs, accts)]
        flow[dest] += spare
        for j in range(runs):
            y = seqs[j][p // 12]
            for k in range(len(accts)):           # below 0 is uncovered shortfall: it never grows
                b = bal[k][j]
                bal[k][j] = b + (rnd(b * (fac[k][y] - 1)) if b > 0 else 0) + flow[k]
        per = [band([max(0, b) for b in x]) for x in bal]
        held = band([sum(max(0, b) for b in v) for v in zip(*bal)])
        net = band([sum(v) for v in zip(*bal)]); short = band([max(0, -b) for b in bal[dest]])
        owed = [s[p][2] if p < len(s) else 0 for s in sch]
        vals = [rnd(v * lvl) for v, _ in pr["assets"]]
        ci[0] += sum(s[p][0] if p < len(s) else 0 for s in sch)
        ci[1] += sum(real(s[p][0]) if p < len(s) else 0 for s in sch)
        nom = dict(nw=[n + sum(vals) - sum(owed) for n in net], held=held, short=short,
                   assets=sum(vals), debts=sum(owed),
                   eq=[v - owed[d] for v, (_, d) in zip(vals, pr["assets"]) if d is not None], per=per)
        tod = {}
        for k, v in nom.items():
            tod[k] = [[real(z) for z in q] for q in v] if k == "per" else \
                [real(z) for z in v] if isinstance(v, list) else real(v)
        tod["assets"] = sum(v for v, _ in pr["assets"])   # flat by definition
        nom["ci"], tod["ci"] = ci
        out.append(dict(p=p, spare=spare, nominal=nom, today=tod))
    totals = [dict(periodsToPayoff=len(s) if (not s or s[-1][2] == 0) else None,
                   nominal=sum(x[0] for x in s),
                   today=sum(rnd(x[0] / index(infl, q + 1)) for q, x in enumerate(s))) for s in sch]
    start = sum(a["bal"] for a in accts) + sum(v for v, _ in pr["assets"]) - sum(d["bal"] for d in pr["debts"])
    return dict(start=start, rows=out, debts=totals)

raw = json.load(open(sys.argv[1]))
bundled = dict(base=raw["baseCpi"]["cpiThousandths"], years=[
    dict(stocks=y["stocksBps"], bonds=y["bondsBps"], cash=y["cashBps"], cpi=y["cpiThousandths"]) for y in raw["years"]])
zero = dict(base=100000, years=[dict(stocks=0, bonds=0, cash=0, cpi=100000)] * 20)
pat = [(2000, 300, 200), (-1000, 800, 300), (1500, -200, 100), (500, 400, 0), (-2500, 1000, 50)]
varying = dict(base=100000, years=[
    dict(stocks=pat[i % 5][0] + 10 * i, bonds=pat[i % 5][1], cash=pat[i % 5][2], cpi=100000 + 3000 * (i + 1)) for i in range(20)])
cash, stocks = (0, 0, 10000), (10000, 0, 0)
home = dict(bal=20000000, apr=600, pay=("term", 360)); card = dict(bal=500000, apr=2400, pay=("minimum", 0))
loan0 = dict(bal=1200000, apr=0, pay=("term", 12))
sample_p = dict(take=583313, other=40000, expenses=155000, dest=None, debts=[home, card],
    accounts=[dict(bal=2500000, c=50000, al=(8000, 2000, 0), pay=800000, tiers=[(5000, 600)], pretax=True),
              dict(bal=300000, c=15000, al=cash, pretax=True), dict(bal=500000, c=10000, al=(6000, 3000, 1000))],
    assets=[(32500000, 0), (1800000, None)])
starter = dict(take=419917, other=0, expenses=150050, dest=None, debts=[], accounts=[], assets=[])
p3 = dict(starter, dest=0, debts=[loan0], accounts=[dict(bal=500000, c=0, al=cash)], assets=[(2000000, 0)])
p4 = dict(starter, expenses=350000, dest=0, debts=[loan0], accounts=[dict(bal=200000, c=0, al=cash)])
p5 = dict(starter, expenses=300000, dest=1, debts=[home, card], assets=[(30000000, 0)],
    accounts=[dict(bal=100000, c=0, al=cash), dict(bal=150000, c=10000, al=stocks),
              dict(bal=1000000, c=5000, al=(6000, 3000, 1000))])
# id, dataset, profile, Horizon, seed, inflation, ContributionGrowth, runs, blockYears, sampled Periods
cases = [("P1", bundled, sample_p, 325, 1, 300, 300, 1000, 5, [0, 12, 119, 324]),
         ("P2", zero, starter, 325, 1, 0, 0, 100, 5, [0, 324]),
         ("P3", zero, p3, 13, 1, 0, 0, 100, 5, [0, 11, 12]),
         ("P4", zero, p4, 25, 1, 0, 0, 100, 5, [0, 5, 6, 11, 14, 24]),
         ("P5", varying, p5, 121, 42, 250, 400, 100, 3, [0, 34, 59, 120])]
if __name__ == "__main__":
    for name, data, pr, h, seed, infl, gr, runs, block, at in cases:
        res = project(data, pr, h, seed, infl, gr, runs, block)
        print("==", name, "start", res["start"], "debts", res["debts"])
        for p in at:
            row = res["rows"][p]
            print(p, "spare", row["spare"]); print("   N", row["nominal"]); print("   T", row["today"])
        first = lambda i: next((r["p"] for r in res["rows"] if r["nominal"]["short"][i] > 0), None)
        print("  first uncovered p50/p90:", first(1), first(2))
        rows = res["rows"]
        print("  spare changes sign at", [b["p"] for a, b in zip(rows, rows[1:]) if (a["spare"] < 0) != (b["spare"] < 0)])
```
