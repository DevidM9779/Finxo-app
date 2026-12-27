# 008. Plan

## Approach

Engine first, then storage and the worker, then the screens, so `pnpm check` stays green throughout:

1. Glossary and draft ADR.
2. The engine from the inside out: the timeline of amounts, the gross pay check, SpareCash and contributions that change over time, then the Comparison.
3. The DebtInsight, which needs only the debt engine.
4. Writing Changes to the profile, and the worker.
5. Pure functions for rows, form values and sentences, then the forms, the Comparison, and the screen.
6. The Debt screen, then the Sankey, then the e2e journey.

**One simulation for both sides.** `projectBaseline` becomes a call to `simulateProfile(input, changes, …)` with no Changes. A Scenario is the same call with its Changes. So the two can't drift apart, and P1–P5 are the safety net for the move.

**A timeline of profiles.** Expense and contribution Changes turn the profile into a few segments: from Period 0, from Period 12, and so on, each a FinancialProfile with that segment's amounts. Taxes, the pre-tax rule and the gross pay check are the existing functions, called once per segment. ExtraPayments aren't in the timeline: they go to the debt engine, which already knows them.

**The gap is taken per run.** Both sides use the same seed, so run j faces the same MarketPath in both (ADR 0019). The NetWorthGap subtracts run by run and only then takes percentiles.

**Nothing new is stored.** The profile already holds one Scenario with up to 50 Changes (ADR 0020).

## Schemas (src/schemas)

**`profile.ts`**: the check behind "Pre-tax deductions cannot be more than gross pay." is taken out of `findExcessDeductions` and exported, so that the engine uses the same rule. The schema behaves as before.

```ts
/** The Earners whose PreTaxDeductions are more than their gross pay, with both amounts. */
excessDeductions({ earners, accounts }): { earnerId: string; index: number; deductions: number }[];
```

**`projection.ts`**: exports `inBothViews`.

**`comparison.ts`** (new). The input is `ProjectionInputSchema`: the Changes are those of `profile.scenarios[0]`.

```ts
MonthlyEffectSchema = z.object({
  period: PeriodSchema, // the last start of a Change that isn't a lump-sum
  leftOver: CentsSchema,
  takeHomePay: CentsSchema,
  preTaxContributions: CentsSchema,
}); // changes against the Baseline, in the Start month's dollars

ComparisonSchema = z.object({
  baseline: ProjectionSchema,
  scenario: ProjectionSchema,
  netWorthGap: inBothViews(z.array(SignedBandSchema).max(MAX_HORIZON_PERIODS)),
  /** The first Period with negative SpareCash. */
  firstShortfall: z.object({
    baseline: PeriodSchema.nullable(),
    scenario: PeriodSchema.nullable(),
  }),
  /** `null` without Changes, or with only lump sums. */
  monthlyEffect: MonthlyEffectSchema.nullable(),
});
```

**`debtInsight.ts`** (new):

```ts
DebtInsightInputSchema = z.object({
  debt: DebtSchema,
  extraPayments: z.array(ExtraPaymentSchema),
  inflationBps: GrowthAssumptionsSchema.shape.inflationBps,
});
DebtInsightRowSchema = z.object({ period, interest, principal, extra, balance }); // NonNegativeCents
DebtPlanSchema = z.object({
  rows: inBothViews(z.array(DebtInsightRowSchema).max(MAX_HORIZON_PERIODS)),
  totalInterest: inBothViews(NonNegativeCentsSchema),
  periodsToPayoff: z.int().min(0).max(600).nullable(),
  /** The first Period in which principal and extra are more than the interest. */
  mostlyPrincipalFrom: PeriodSchema.nullable(),
});
DebtInsightSchema = z.object({
  current: DebtPlanSchema,
  minimum: DebtPlanSchema.nullable(), // null for an amortized Debt
  withExtra: DebtPlanSchema.nullable(), // null without ExtraPayments
});
```

All types come from `z.infer`.

## Engine (src/engine)

```ts
// profileInputs.ts: toDebtInput gets the ExtraPayments, none by default
toDebtInput(debt: ProfileDebt, horizonPeriods: number, extraPayments?: readonly ExtraPayment[]): DebtSimulationInput;

// scenario/timeline.ts
interface TimelineSegment { fromPeriod: number; profile: FinancialProfile }
/** The profile with the amounts in force from each Period on. The first segment starts at 0. */
timeline(profile: FinancialProfile, changes: readonly Change[]): TimelineSegment[];
segmentAt(segments: readonly TimelineSegment[], period: number): TimelineSegment;
extraPaymentsOf(changes: readonly Change[], debtId: string): ExtraPayment[];

// scenario/findExcessContributions.ts
/** Per Earner, the first month in which the PreTaxDeductions are more than gross pay. */
findExcessContributions(profile, changes): { earnerId: string; fromPeriod: number; deductions: Cents; grossMonthlyIncome: Cents }[];

// scenario/spareCash.ts: one more argument, none by default
spareCash(profile, table, schedules, horizonPeriods, changes?: readonly Change[]): Cents[];

// growth/simulateAccounts.ts: one more argument and one more result
simulateAccounts(input, dataset, cashFlow?, contributions?: readonly (readonly Cents[])[]): {
  projection; net; uncoveredShortfall; netRuns: Float64Array[]; // per Period, one amount per run
};

// scenario/simulateProfile.ts: the body of projectBaseline today
simulateProfile(input: ProjectionInput, changes: readonly Change[], table, dataset): {
  projection: Projection; spare: Cents[]; schedules: DebtSchedule[]; netRuns: Float64Array[];
};

// scenario/monthlyEffect.ts
monthlyEffect(profile, changes, table, schedules: readonly DebtSchedule[]): MonthlyEffect | null;

// scenario/compareScenario.ts
compareScenario(input: ProjectionInput, table: TaxYearTable, dataset: HistoricalReturns): Comparison;

// loans/debtInsight.ts
debtInsight(input: DebtInsightInput): DebtInsight;
/** One amount per row, deflated to Today's dollars. projectBaseline uses it for interest. */
inTodaysDollars(amounts: readonly Cents[], inflationBps: number): Cents[];
```

**Timeline.** Segments start at 0 and at each distinct `fromPeriod` of an `expense-amount` or `contribution-amount` Change. In each, an amount is that of its latest Change with `fromPeriod` ≤ the segment's start, else the profile's own. Two from the same Period can't exist (EC-1).

**SpareCash in Period p** is the formula of spec 007, with Take-home pay, Expenses and after-tax contributions of the segment in force, and the payments of the DebtSchedules with ExtraPayments. `estimateTaxes` runs once per segment. The amounts are in the Start month's dollars, so the same indexes as before apply:

```
  roundCents(takeHomePay(segment) × pay) + roundCents(OtherIncomes × prices)
− roundCents(Expenses(segment) × prices) − Σ payments − Σ roundCents(contribution(segment) × pay)
```

**Contributions.** `contributions[i][p]` is the amount of Account i in the Start month's dollars in Period p. Missing means `monthlyContribution` in every Period. The growth loop still multiplies it with ContributionGrowth and rounds it once. The simulated pot has 0.

**Gross pay (AC-8).** Pay and contributions rise at the same rate, so comparing them in the Start month's dollars once per segment covers every month. `findExcessContributions` calls `excessDeductions` on each segment and keeps the first hit per Earner.

`compareScenario` throws an `Error` if there is an excess. That is a bug in the caller, because the screen checks first (AC-10).

**NetWorthGap in Period p**, Nominal: for each run, `(netRuns of the Scenario − netRuns of the Baseline) − (Debts of the Scenario − Debts of the Baseline)`, then `nearestRankBand`. Assets are the same on both sides. In Today's dollars: `roundCents(nominal / level)`.

**MonthlyEffect**, at L = the latest `fromPeriod` of a Change that isn't a `lump-sum`, comparing the segment at L with the profile:

```
leftOver = Δ Take-home pay − Δ after-tax contributions − Δ Expenses
         − Σ recurring ExtraPayments in force at L whose Debt still has a row at L in the Scenario
```

These are whole Cents, so nothing is rounded. With 0% inflation and ContributionGrowth it is the change in SpareCash at L, except for a lump-sum at L, a payment that is cut at payoff, and payments freed up by an earlier payoff.

**DebtInsight.** Three calls to `simulateDebt` over 600 Periods: the Debt as it is, a `revolving` one with `paymentPlan: { kind: 'minimum' }`, and with the ExtraPayments. `principal` is `scheduledPrincipal`. Amounts in Today's dollars are `roundCents(nominal / growthIndex(inflationBps, p + 1))`, and the total interest adds up the rounded interest, as in spec 007. So `/debt/:debtId`, the Comparison and the Baseline Projection show the same totals.

**Rounding:** one `roundCents()` per money amount per Period (ADRs 0018 and 0019). No new rounding point.

## Persistence (src/db)

No migration and no new version. `PROFILE_SCHEMA_VERSION` stays 2.

```ts
// changeScenario.ts: pure functions, called through profileRepository.update()
putChange(profile, change: Change, newScenarioId: string): FinancialProfile; // adds, or replaces the one with its id
removeChange(profile, changeId: string): FinancialProfile;
removeAllChanges(profile): FinancialProfile; // the Scenario stays, empty
/** The Account with a balance and contribution of 0, and a Change for its contribution. */
addAccountToScenario(profile, account: ProfileAccount, ids: { changeId; scenarioId }): FinancialProfile;
```

`src/lib/saveEdit.ts` gets an optional second argument, `check(edited) => string | null`, which runs in the same transaction after the schema. A reason stops the save. The contribution forms pass the check of AC-9: any excess of the Earner who funds the edited Account.

## Workers

```ts
// runComparison.ts: plain function, tested without a worker
runComparison(input: unknown): { ok: true; comparison: Comparison } | { ok: false; reason: 'too-large' };
// projection.worker.ts
Comlink.expose({ runProjection, runComparison });
// projectionClient.ts: both start one worker per run, with the same code
startProjection(input); startComparison(input);
```

A Comparison simulates twice, so it takes about twice as long as the Baseline: roughly 0.35 s for 4 Accounts over 325 Periods on a development Mac, estimated from the 0.17 s that spec 007 measured. `netRuns` holds 1,000 × 600 numbers per side, about 10 MB together, and never leaves the worker.

The DebtInsight runs on the main thread: at most 3 × 600 rows of integer math per keystroke. The field uses `useDeferredValue`, so typing stays smooth.

## UI (src/features, src/ui)

**Routes** (`src/app/App.tsx`): `/scenario` → `ScenarioScreen`, `/debt/:debtId` → `DebtScreen`, both up to 768px wide.

**State** (ADR 0008): `scenarioStore.ts` (Zustand) holds which form is open. The view stays in `projectionStore`. What the user types lives in the forms, and `/debt` keeps its field in local state.

**`useSimulation(start, input)`** is `useProjection` without its fixed worker call. `useProjection` and `useComparison` are thin wrappers, and the behavior and tests of `useProjection` don't change.

**`/scenario` at 375px** (343px of content):

```
Finxo
Try changes
See your month   Your numbers   See your future
See how changes could play out, compared with ...

Your changes
 Home loan                                    >
  $200.00 extra a month, from December 2026
 Dining out                                   >
  $450.00 → $300.00 a month, from January 2027
[ Pay extra on a debt ] [ Change an expense ]
[ Change a contribution ] [ Add an account ]
Remove all changes

Compared with changing nothing
An estimate, not a promise. Both sides use ...
[ Today's dollars | Nominal ]
Once every change has started, an estimated $167.00 ...

Net worth
By the end of 2053, the year you turn 67
              No changes     With changes
 Pessimistic  $1,956,514     $2,073,060
 Median       $2,494,292     $2,643,947
 Optimistic   $3,402,716     $3,627,711
Difference in net worth, with each ...
 Pessimistic +$94,987 · Median +$149,146 · Optimistic +$251,479
 [ chart: Band of the difference ]
 > Show as a table

Debts
 Home loan (link)
              Nov 2056       Nov 2047
              $169,498       $122,292
  9 years sooner · An estimated $47,206 less interest
Equity / Accounts / Assumptions
```

**`/debt/:debtId` at 375px**: heading, links back to the Sankey and `/scenario`, the toggle, the field, a table with 2 or 3 columns (Minimum only, Now, With extra), the lines of AC-25, the chart, "Show as a table", the Tip, the button, and the Assumptions. The field and the table are close together, so both are visible above a phone's keyboard.

**`src/features/scenarios/`**

| File                                                                                              | Content                                                                                 |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `ScenarioScreen.tsx`, `scenarioStore.ts`, `useComparison.ts`                                      | Loading, missing, invalid, over gross pay, no Changes, no birth year, or the Comparison |
| `changeRows.ts`, `ChangeList.tsx`                                                                 | The rows with the notes of EC-4 and EC-5, the buttons and "Remove all changes"          |
| `changeForms.ts`                                                                                  | Form schemas and values of the three Changes, tested by a round trip                    |
| `ChangeSheets.tsx`, `ExtraPaymentForm.tsx`, `AmountChangeForm.tsx`, `StartFields.tsx`             | The open form, on any screen. `AmountChangeForm` serves Expenses and contributions      |
| `contributionProblem.ts`                                                                          | The sentences of AC-9 and AC-10                                                         |
| `comparisonText.ts`                                                                               | The sentences that depend on data: MonthlyEffect, Shortfall, sooner, less interest      |
| `NetWorthComparison.tsx`, `DebtsComparison.tsx`, `EquityComparison.tsx`, `AccountsComparison.tsx` | The four parts                                                                          |

**`src/features/debts/`**: `DebtScreen.tsx`, `debtPoints.ts` (first payment, each December, last payment), `debtText.ts`, `PaymentsChart.tsx` (Recharts stacked `Area`, dashed `Line`), `BalanceChart.tsx` (one `Line` per plan, told apart by dash and label, not only by color).

**Reused:** `ItemFormFrame`, `useSaveItem`, `BandChart` (with an optional line at 0), `PointsTable`, `ViewToggle`, `AssumptionsSection` (with optional extra lines), `AssumptionsForm`, `BirthYearForm`, `StaleBalances`, `ItemSheets`, and the texts of `projectionText.ts`.

- `ItemFormFrame` gets an optional `onRemoveNow`, because removing a Change asks nothing.
- `AccountForm` gets an optional `forScenario`: no balance field, no allocation field for `savings`, a contribution above 0, and `addAccountToScenario` as its save.
- `PointsTable` labels rows with a year and an age. The Debt screen has no age, so the row label becomes optional text.

**Sankey** (`NodeSheet.tsx`, `nodeItems.ts`): "Try a change" closes the Node sheet and opens a form of `ChangeSheets` on the same screen, like the item forms. After a Save it navigates to `/scenario`. An `expense` Node with several Expenses opens the form with those Expenses first and none chosen. "What this debt costs" is a link.

**Charts** use the tokens in `index.css`: interest `--node-shortfall`, principal `--node-debt`, extra `--node-account`, with labels. They are hidden from screen readers, and the table is their accessible version.

## Files to touch

| Path                                                                                                                                                      | New/Modify | Why                               | Protected?                    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------------------------------- | ----------------------------- |
| `docs/product.md`                                                                                                                                         | Modify     | Glossary                          | No                            |
| `docs/decisions/0024-scenario-comparison-model.md`                                                                                                        | New        | Draft ADR                         | New Proposed ADRs are allowed |
| `src/schemas/comparison.ts`, `src/schemas/debtInsight.ts`                                                                                                 | New        | Results                           | No                            |
| `src/schemas/profile.ts`, `src/schemas/projection.ts`                                                                                                     | Modify     | Export the shared rule and helper | No                            |
| `src/engine/scenario/{timeline,findExcessContributions,simulateProfile,monthlyEffect,compareScenario}.ts`                                                 | New        | The Comparison                    | No                            |
| `src/engine/scenario/{spareCash,projectBaseline}.ts`, `src/engine/growth/simulateAccounts.ts`, `src/engine/profileInputs.ts`                              | Modify     | Accept Changes                    | No                            |
| `src/engine/loans/debtInsight.ts`                                                                                                                         | New        | The Insight                       | No                            |
| `src/engine/__fixtures__/scenarios.ts`                                                                                                                    | New        | Golden cases                      | New fixtures are allowed      |
| `src/db/changeScenario.ts`                                                                                                                                | New        | Write Changes                     | No                            |
| `src/lib/saveEdit.ts`, `src/features/items/useSaveItem.ts`                                                                                                | Modify     | An extra check in the same save   | No                            |
| `src/workers/runComparison.ts`                                                                                                                            | New        | The run                           | No                            |
| `src/workers/projection.worker.ts`, `src/workers/projectionClient.ts`                                                                                     | Modify     | A second call                     | No                            |
| `src/features/scenarios/*`, `src/features/debts/*`                                                                                                        | New        | The screens                       | No                            |
| `src/features/projections/{useSimulation.ts,useProjection.ts,BandChart.tsx,PointsTable.tsx,AssumptionsSection.tsx,DebtsSection.tsx,ProjectionScreen.tsx}` | New/Modify | Reuse and links                   | No                            |
| `src/features/items/{AccountForm.tsx,accountFormSchema.ts,ItemFormFrame.tsx,NumbersScreen.tsx}`                                                           | Modify     | New Account in a Scenario, links  | No                            |
| `src/features/sankey/{NodeSheet.tsx,nodeItems.ts,SankeyScreen.tsx}`, `src/app/App.tsx`                                                                    | Modify     | "Try a change", links, routes     | No                            |
| `tests/e2e/scenario.spec.ts`                                                                                                                              | New        | The journey                       | No                            |

## Tests

**Golden cases** in `src/engine/__fixtures__/scenarios.ts`, written once, because the guard hook protects the file as soon as it exists. Reference: the Python script in the appendix, which shares no code with the engine. It uses the approved script of spec 007 for the markets, growth and rounding. Its Baselines give the approved P1 (C1), P3 (C2) and P5 (C3) exactly, D1 without extra gives debt G1, and D2 gives debt G10. Its tax function gives the approved Take-home pay of 583,313 and 419,917. C2 can also be checked by hand.

| ID  | Dataset       | Baseline | Changes                                                                                                                                                         | Horizon |
| --- | ------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| C1  | `bundled`     | P1       | The Scenario stored in `sampleProfile`                                                                                                                          | 325     |
| C2  | `zeroReturns` | P3       | Extra on the loan: 50,000 in Periods 0–1, lump sum 300,000 in Period 3. Housing 100,050 from Period 2, 170,050 from Period 6                                    | 13      |
| C3  | `varying`     | P5       | Extra on the card: 30,000 from Period 6, lump sum 200,000 in Period 3. `brokerage` contribution 0 from Period 24, `roth-ira` contribution 20,000 from Period 12 | 121     |

C1 needs the bundled data, which the engine can't import (ADR 0014), so its test lives in `src/workers/`.

**C1**, Scenario side. The Baseline is P1.

| Period | SpareCash | Net worth, Nominal                      | Net worth, Today's dollars              | NetWorthGap, Nominal                 | NetWorthGap, Today's dollars        | Debts, Nominal |
| ------ | --------- | --------------------------------------- | --------------------------------------- | ------------------------------------ | ----------------------------------- | -------------- |
| 0      | 303,403   | 17,597,736 / 17,663,172 / 17,695,278    | 17,554,442 / 17,619,717 / 17,651,744    | 0 / 0 / 0                            | 0 / 0 / 0                           | 20,455,090     |
| 1      | 319,721   | 18,112,406 / 18,245,483 / 18,311,684    | 18,023,395 / 18,155,818 / 18,221,694    | 15,026 / 15,078 / 15,136             | 14,952 / 15,004 / 15,062            | 20,410,030     |
| 12     | 322,255   | 24,013,681 / 24,877,249 / 25,439,322    | 23,256,896 / 24,093,248 / 24,637,608    | 190,996 / 192,623 / 194,147          | 184,977 / 186,553 / 188,029         | 19,904,075     |
| 119    | 474,397   | 105,683,913 / 119,451,270 / 135,366,769 | 78,638,757 / 88,882,963 / 100,725,589   | 3,235,918 / 4,090,601 / 5,042,758    | 2,407,827 / 3,043,791 / 3,752,286   | 13,609,266     |
| 324    | 1,025,377 | 461,622,314 / 588,745,484 / 807,806,795 | 207,306,041 / 264,394,705 / 362,771,087 | 21,151,402 / 33,211,298 / 55,998,539 | 9,498,703 / 14,914,580 / 25,147,908 | 0              |

At Period 324, Nominal / Today's dollars:

- 401(k): 96,746,078 / 189,135,749 / 374,638,348 and 43,446,874 / 84,937,366 / 168,243,151. The Baseline has 37,600,738 / 73,676,629 / 146,435,914 in Today's dollars.
- Pot: 230,074,067 / 284,364,442 / 353,876,561 and 103,322,007 / 127,702,810 / 158,919,417. The Baseline has 101,412,097 / 126,219,117 / 157,820,493 in Today's dollars.
- HSA and Roth IRA: as in P1.
- Equity in the home: 72,369,937 and 32,500,000. Baseline: 68,528,489 and 30,774,877.
- Interest by the end of the Horizon: 16,076,312 and 12,979,077. Baseline: 23,700,892 and 17,544,851.

Home loan: 252 Periods, 15,187,618 and 12,229,162. Card: 234, as in P1. No Period with negative SpareCash. MonthlyEffect: Period 12, Take-home pay −11,700, pre-tax contributions +15,000, left over −16,700.

By hand: 15,000 more before tax saves 22% federal income tax, 3,300, and no FICA, because 401(k) deferrals don't lower it. So Take-home pay falls by 11,700.

**C2.** Every percentile is the same, and both views are equal. The loan is paid off after 8 Periods instead of 12.

| Period | SpareCash, Baseline | SpareCash, Scenario | Account   | Debts     | Net worth | NetWorthGap |
| ------ | ------------------- | ------------------- | --------- | --------- | --------- | ----------- |
| 0      | 169,867             | 119,867             | 619,867   | 1,050,000 | 1,569,867 | 0           |
| 1      | 169,867             | 119,867             | 739,734   | 900,000   | 1,839,734 | 0           |
| 2      | 169,867             | 219,867             | 959,601   | 800,000   | 2,159,601 | 50,000      |
| 3      | 169,867             | −80,133             | 879,468   | 400,000   | 2,479,468 | 100,000     |
| 4      | 169,867             | 219,867             | 1,099,335 | 300,000   | 2,799,335 | 150,000     |
| 5      | 169,867             | 219,867             | 1,319,202 | 200,000   | 3,119,202 | 200,000     |
| 6      | 169,867             | 149,867             | 1,469,069 | 100,000   | 3,369,069 | 180,000     |
| 12     | 269,867             | 249,867             | 2,868,271 | 0         | 4,868,271 | 60,000      |

First negative SpareCash: Period 3, none in the Baseline. MonthlyEffect: Period 6, left over −20,000.

**C3**, Nominal, Scenario side. The Baseline is P5.

| Period | SpareCash | Net worth                            | NetWorthGap                 | Brokerage                         | UncoveredShortfall          | Debts      |
| ------ | --------- | ------------------------------------ | --------------------------- | --------------------------------- | --------------------------- | ---------- |
| 0      | −29,993   | 10,808,440 / 10,825,681 / 10,834,649 | 0 / 0 / 0                   | 126,616 / 130,623 / 132,343       | 0 / 0 / 0                   | 20,475,090 |
| 3      | −227,415  | 10,993,609 / 11,058,944 / 11,094,478 | 0 / 0 / 0                   | 0 / 0 / 0                         | 116,584 / 122,623 / 135,143 | 20,200,058 |
| 34     | 5,271     | 14,117,587 / 14,206,147 / 14,380,140 | 193,008 / 232,462 / 243,208 | 0 / 0 / 0                         | 503,752 / 509,791 / 522,311 | 19,240,527 |
| 59     | 26,337    | 17,319,148 / 17,638,883 / 17,904,288 | 365,799 / 416,825 / 454,080 | 0 / 0 / 0                         | 102,761 / 108,800 / 121,320 | 18,610,880 |
| 120    | 88,040    | 28,557,681 / 29,751,014 / 30,914,398 | 643,991 / 784,728 / 901,690 | 2,827,816 / 3,482,782 / 4,063,829 | 0 / 0 / 0                   | 16,700,936 |

The NetWorthGap at Period 120 is 502,051 / 611,768 / 702,951 in Today's dollars. Card: 15 Periods, 76,955 Nominal and 76,113 in Today's dollars. First negative SpareCash: Period 0 on both sides. MonthlyEffect: Period 24, left over −5,000: the card is paid off by then, so its extra payment no longer counts.

**D1–D5**, DebtInsight. Inflation is 300, and 0 in D4.

| ID  | Debt                          | ExtraPayments                        | Plan      | Payoff | Interest, Nominal | Interest, Today's dollars | Mostly principal from |
| --- | ----------------------------- | ------------------------------------ | --------- | ------ | ----------------- | ------------------------- | --------------------- |
| D1  | Home loan of `sampleProfile`  | 20,000 from 0                        | current   | 360    | 23,167,704        | 16,949,776                | 222                   |
| D1  |                               |                                      | withExtra | 252    | 15,187,618        | 12,229,162                | 113                   |
| D2  | Card of `sampleProfile`       | 5,000 from 0                         | current   | 234    | 888,694           | 749,915                   | 199                   |
| D2  |                               |                                      | minimum   | 234    | 888,694           | 749,915                   | 199                   |
| D2  |                               |                                      | withExtra | 67     | 308,897           | 292,781                   | 1                     |
| D3  | The same card, fixed 20,000   | 5,000 from 0, lump sum 100,000 in 11 | current   | 36     | 200,057           | 193,799                   | 1                     |
| D3  |                               |                                      | minimum   | 234    | 888,694           | 749,915                   | 199                   |
| D3  |                               |                                      | withExtra | 21     | 118,741           | 116,534                   | 0                     |
| D4  | 1,200,000 at 0%, 12 months    | 50,000 from 0                        | current   | 12     | 0                 | 0                         | 0                     |
| D4  |                               |                                      | withExtra | 8      | 0                 | 0                         | 0                     |
| D5  | Card 100,000,000 at 2,400 bps | 50,000 from 0                        | current   | none   | 199,519,006       | 160,344,917               | none                  |
| D5  |                               |                                      | withExtra | 303    | 169,707,279       | 143,330,212               | 234                   |

D1, first payment (interest, principal, extra, balance): 100,000, 19,910, 20,000, 19,960,090 in Nominal and 99,754, 19,861, 19,951, 19,910,984 in Today's dollars. The script prints four rows of every plan in both views, and the fixture holds all of them.

**E1–E5**, gross pay. One Earner with gross pay 500,000 and benefit premiums 5,000, a `401k` and a payroll `hsa`, each with a contribution of 0 in the profile, plus a `roth-401k`. Reference: adding by hand.

| ID  | Changes                                                                       | Result                   |
| --- | ----------------------------------------------------------------------------- | ------------------------ |
| E1  | 401(k) 495,000 from 0                                                         | none (exactly gross pay) |
| E2  | 401(k) 495,001 from 0                                                         | from Period 0, 500,001   |
| E3  | 401(k) 300,000 from 6, HSA 200,000 from 12                                    | from Period 12, 505,000  |
| E4  | 401(k) 495,000 from 3, with an HSA of 10,000 in the profile that stops from 3 | none                     |
| E5  | Roth 401(k) 600,000 from 0                                                    | none (after tax)         |

**Property tests (fast-check)**, with 100 runs and short Horizons:

- Without Changes, both sides of a Comparison are equal, and every NetWorthGap is 0 (AC-5).
- The Baseline of a Comparison equals `projectBaseline`, whatever the Scenario is.
- A Change that sets the current amount changes nothing. A Change from Period q changes nothing before q.
- With 0% returns, no inflation, and no interest on Debts, the NetWorthGap in Period p is the sum over all Periods up to p of the change in Take-home pay, pre-tax contributions and EmployerMatch, minus the change in Expenses. No money appears or disappears.
- With inflation and ContributionGrowth 0 and no `lump-sum`, the SpareCash of both sides differs by `leftOver` at L, for profiles without Debts.
- `findExcessContributions` is empty exactly when every segment of the timeline parses with `FinancialProfileSchema`.
- p10 ≤ p50 ≤ p90 in every NetWorthGap, nothing is mutated, and every result parses with its schema.
- DebtInsight: interest + principal + extra equals the payment of the DebtSchedule. With extra, a Debt is never paid off later and never costs more interest. The totals equal those of `projectBaseline`.
- `putChange`, `removeChange` and `addAccountToScenario` give valid profiles, and `removeChange` undoes `putChange` of a new Change. After `addAccountToScenario`, Net worth, Debts and Equity of `projectBaseline` are unchanged (AC-16).

**Component tests** replace `startComparison` with a function that runs `runComparison` directly. They check text, tables and forms, not SVG shapes. **E2e** uses the real worker, also in WebKit.

## ADR impact

Draft for `docs/decisions/0024-scenario-comparison-model.md`:

```md
# 0024. Scenario and Comparison: a timeline of amounts, and the gap per simulated market

- Status: Proposed
- Date: 2026-12-27

## Context

A Scenario's Changes are stored (ADR 0020), but nothing applies them. Open points: how amounts and taxes change partway through a Projection; how to compare two Bands without showing one market number (ADR 0011); what happens when contributions become more than gross pay, which spec 004 left to this step; and how a user adds an Account when a Change can only point to an existing one.

## Decision

- **One simulation.** The Baseline is a Scenario without Changes. Both use the same function, seed and Horizon.
- **A timeline.** Expense and contribution Changes split the Projection into segments with fixed amounts in the Start month's dollars. Taxes are estimated once per segment, so a pre-tax contribution lowers them. Later years keep the rules of ADR 0023.
- **ExtraPayments** go to the debt engine and stay fixed in Nominal, like the regular payment.
- **The NetWorthGap is taken per MarketPath**, then as a Band. The Comparison shows it next to both Net worth Bands, and its chart shows only the gap.
- **Budget:** a Scenario may cost more than there is. The rules for negative SpareCash apply, and the screen says so.
- **Gross pay is a limit.** Pre-tax contributions plus benefit premiums can't be more than gross pay in any segment. A Save in the Scenario is refused. An edit of the real numbers never is: the Comparison then pauses and says why. The check is not part of the profile's schema.
- **A new Account** is stored in the profile with a balance and contribution of 0, plus a contribution Change. A new `savings` Account counts as all cash, like the simulated pot it can replace, so the Baseline stays the same.

## Alternatives considered

- **Subtracting the medians, or percentile by percentile:** simple, but one is a single market number, and neither is a difference that any market produced.
- **Overlaying both Bands in the chart:** familiar, but the ranges are much wider than the effect, so the lines touch.
- **Keeping the taxes of the Baseline:** simpler, but hides that pre-tax saving costs less than it puts in.
- **Validating the Scenario in the schema:** one rule in one place, but a what-if would block entering a lower salary or restoring a Backup.
- **Capping contributions silently:** always gives a result, but not for what the user entered.
- **A fourth kind of Change, `new-account`:** keeps the profile clean, but needs new links, form rules and Backup handling for one case.

## Consequences

- A Comparison takes about twice as long as a Baseline Projection.
- Accounts that were only tried out stay in "Your numbers" with 0 until the user removes them.
- Users can't get the gap by subtracting the rows they see. The screen explains why.
- Revisit for several Scenarios, Changes to income, or a Sankey with the Changes applied (ADR 0021).
```

It supersedes nothing.

## Approvals needed

- None before `/build`. No protected file is modified: the fixture and the ADR are new files, which ADR 0016 allows.
- After the build: your decision on ADR 0024 (Proposed → Accepted or Rejected).
- If a golden value turns out wrong after the fixture exists, changing it needs approval.

## Risks and open follow-ups

- **Size.** 27 tasks, more than spec 007. The engine (T2–T9) and storage and worker (T10–T13) change nothing on the screens, so the build can pause after either. The Debt screen (T23–T25) needs the Scenario screen only for its button.
- **A gap that surprises.** Paying off a 6% loan can show a smaller gain than investing in stocks, with a wider Band. The screen shows both ends and doesn't rank Changes, but watch whether users read it as advice.
- **Slow phones.** Twice the work of spec 007. The last Comparison stays visible while the next one runs.
- **`simulateAccounts` gets a fourth argument.** If one more is ever needed, turn them into one options object.
- **Recharts with 600 points per keystroke.** `useDeferredValue` should be enough. If not, the chart can use yearly points.
- **Follow-ups:** a Sankey with the Changes applied, dragging, several Scenarios, Changes to income, live Net worth while typing, and the GlossaryTerms of spec.md.

## Appendix: reference script (copied into the fixture header by Task 2)

Run with `python3 scenario_reference.py src/data/historicalReturns.json`, with the script of spec 007's appendix next to it as `projection_reference.py`. It uses only the standard library.

```python
# Independent reference for spec 008. It shares no code with the TypeScript engine.
# It needs the approved script of spec 007 (its plan.md, appendix) next to it as projection_reference.py.
import sys
from fractions import Fraction as F
import projection_reference as b
from projection_reference import rnd, frnd, index, rng, sample, factor, match, band

# 2026, single: IRS Rev. Proc. 2025-32 (4.01 Table 3, 4.14), SSA wage base, IRC 3101. Annual Cents.
LIMITS = [1240000, 5040000, 10570000, 20177500, 25622500, 64060000, None]
RATES = [1000, 1200, 2200, 2400, 3200, 3500, 3700]
def take_home(gross, retirement, cafeteria):
    income = max(0, 12 * (gross - retirement - cafeteria) - 1610000); fica = 12 * (gross - cafeteria)
    fed, low = 0, 0
    for top, rate in zip(LIMITS, RATES):
        if income > low: fed += ((income if top is None else min(income, top)) - low) * rate
        low = top
    month = lambda x: frnd(F(x, 120000))
    return gross - retirement - cafeteria - month(fed) - month(min(fica, 18450000) * 620) \
        - month(fica * 145 + max(0, fica - 20000000) * 90)

def debt_rows(d, extras):                         # (interest, regular principal, extra, balance)
    bal, apr = d["bal"], d["apr"]; kind, val = d["pay"]; rows = []
    if kind == "term":
        g = (1 + F(apr, 120000)) ** val
        sched = frnd(F(bal, val)) if apr == 0 else frnd(bal * F(apr, 120000) * g / (g - 1))
    for p in range(600):
        if bal == 0: break
        i = frnd(F(bal * apr, 120000)); owed = bal + i
        if kind == "term": pay = owed if p == val - 1 else sched
        elif kind == "payment": pay = val
        else:
            pay = max(2500, i + frnd(F(bal, 100)))
            if kind == "fixed": pay = max(pay, val)
        pay = min(pay, owed)
        due = lambda x: x[1] == p if len(x) == 2 else x[1] <= p and (x[2] is None or p <= x[2])
        extra = min(owed - pay, sum(x[0] for x in extras if due(x)))
        bal = owed - pay - extra; rows.append((i, pay - i, extra, bal))
    return rows

def at(base, steps, p):                           # the latest amount that has started
    started = [s for s in steps if s[0] <= p]
    return max(started)[1] if started else base

def simulate(data, pr, ch, horizon, seed, infl, growth, runs, block):
    accts = [dict(a) for a in pr["accounts"]]; dest = pr["dest"]; own = len(accts)
    if dest is None:
        accts.append(dict(bal=0, c=0, al=(0, 0, 10000))); dest = own
    r = rng(seed); ys = data["years"]; prev = [data["base"]] + [y["cpi"] for y in ys]
    seqs = [sample(r, len(ys), block) for _ in range(runs)]
    fac = [[factor(prev[i], y, a["al"], infl) for i, y in enumerate(ys)] for a in accts]
    bal = [[a["bal"]] * runs for a in accts]
    sch = [debt_rows(d, ch.get("extra", {}).get(i, [])) for i, d in enumerate(pr["debts"])]
    out = []
    for p in range(horizon):
        up, exp, lvl = index(growth, p), index(infl, p), index(infl, p + 1)
        base = [at(a["c"], ch.get("contribution", {}).get(i, []), p) for i, a in enumerate(accts)]
        spend = sum(at(e, ch.get("expense", {}).get(i, []), p) for i, e in enumerate(pr["expenses"]))
        put = lambda kind: sum(c for c, a in zip(base, accts) if a.get("pretax") == kind)
        take = take_home(pr["gross"], put("retirement"), put("cafeteria") + pr["premiums"])
        cs = [rnd(c * up) for c in base]
        paid = sum(sum(s[p][:3]) if p < len(s) else 0 for s in sch)
        spare = rnd(take * up) + rnd(pr["other"] * exp) - rnd(spend * exp) - paid \
            - sum(c for c, a in zip(cs, accts) if not a.get("pretax"))
        flow = [c + match(c, rnd(a.get("pay", 0) * up), a.get("tiers", [])) for c, a in zip(cs, accts)]
        flow[dest] += spare
        for j in range(runs):
            y = seqs[j][p // 12]
            for k in range(len(accts)):
                v = bal[k][j]; bal[k][j] = v + (rnd(v * (fac[k][y] - 1)) if v > 0 else 0) + flow[k]
        owed = sum(s[p][3] if p < len(s) else 0 for s in sch)
        fixed = sum(rnd(v * lvl) for v, _ in pr["assets"]) - owed
        out.append(dict(p=p, lvl=lvl, take=take, spare=spare, owed=owed, net=[sum(v) + fixed for v in zip(*bal)],
                        short=band([max(0, -v) for v in bal[dest]]), per=[band([max(0, v) for v in x]) for x in bal]))
    totals = [dict(payoff=len(s) if (not s or s[-1][3] == 0) else None, nominal=sum(x[0] for x in s),
                  today=sum(rnd(x[0] / index(infl, q + 1)) for q, x in enumerate(s))) for s in sch]
    return out, totals, sch

cash, stocks = (0, 0, 10000), (10000, 0, 0)
sample_p = dict(b.sample_p, gross=800000, premiums=5000, expenses=[50000, 60000, 45000], accounts=[
    dict(b.sample_p["accounts"][0], pretax="retirement"), dict(b.sample_p["accounts"][1], pretax="cafeteria"),
    b.sample_p["accounts"][2]])
starter = dict(gross=500000, premiums=0, other=0, expenses=[150050], dest=None, debts=[], accounts=[], assets=[])
c2 = dict(starter, dest=0, debts=[b.loan0], accounts=[dict(bal=500000, c=0, al=cash)], assets=[(2000000, 0)])
c3 = dict(starter, expenses=[300000], dest=1, debts=[b.home, b.card], assets=[(30000000, 0)],
          accounts=b.p5["accounts"])
# Steps are (fromPeriod, new amount). ExtraPayments are (amount, first, last or None), or (amount, Period) for a lump sum.
own = dict(extra={0: [(20000, 0, None)]}, expense={2: [(1, 30000)]}, contribution={0: [(12, 65000)]})
cases = [
    ("C1", b.bundled, sample_p, own, 325, 1, 300, 300, 1000, 5, [0, 1, 12, 119, 324]),
    ("C2", b.zero, c2, dict(extra={0: [(50000, 0, 1), (300000, 3)]}, expense={0: [(2, 100050), (6, 170050)]}),
     13, 1, 0, 0, 100, 5, [0, 1, 2, 3, 4, 5, 6, 12]),
    ("C3", b.varying, c3, dict(extra={1: [(30000, 6, None), (200000, 3)]}, contribution={1: [(24, 0)], 2: [(12, 20000)]}),
     121, 42, 250, 400, 100, 3, [0, 3, 34, 59, 120]),
]
def monthly_effect(pr, ch, sch):                  # in the Start month's dollars, once every Change has started
    starts = [f for kind in ("expense", "contribution") for steps in ch.get(kind, {}).values() for f, _ in steps]
    starts += [x[1] for xs in ch.get("extra", {}).values() for x in xs if len(x) == 3]
    if not starts: return None
    p = max(starts); con = ch.get("contribution", {}); acc = pr["accounts"]
    new = [at(a["c"], con.get(i, []), p) for i, a in enumerate(acc)]; old = [a["c"] for a in acc]
    put = lambda cs, kind: sum(c for c, a in zip(cs, acc) if a.get("pretax") == kind)
    take = lambda cs: take_home(pr["gross"], put(cs, "retirement"), put(cs, "cafeteria") + pr["premiums"])
    d_take, d_after = take(new) - take(old), put(new, None) - put(old, None)
    d_exp = sum(at(e, ch.get("expense", {}).get(i, []), p) - e for i, e in enumerate(pr["expenses"]))
    extra = sum(x[0] for i, xs in ch.get("extra", {}).items() if p < len(sch[i])
                for x in xs if len(x) == 3 and x[1] <= p and (x[2] is None or p <= x[2]))
    return dict(period=p, preTax=sum(new) - sum(old) - d_after, takeHomePay=d_take, leftOver=d_take - d_after - d_exp - extra)

def insight(d, extras, infl):                     # DebtInsight: every plan of one Debt
    plans = dict(current=debt_rows(d, []))
    if d["pay"][0] in ("minimum", "fixed"): plans["minimum"] = debt_rows(dict(d, pay=("minimum", 0)), [])
    if extras: plans["withExtra"] = debt_rows(d, extras)
    for name, rows in plans.items():
        real = lambda v, p: rnd(v / index(infl, p + 1))
        more = next((p for p, r in enumerate(rows) if r[1] + r[2] > r[0]), None)
        print("  ", name, "payoff", len(rows) if rows[-1][3] == 0 else None, "interest", sum(r[0] for r in rows),
              sum(real(r[0], p) for p, r in enumerate(rows)), "more principal from", more)
        for p in sorted({0, 1, len(rows) // 2, len(rows) - 1}):
            print("     ", p, "nominal", rows[p], "today", tuple(real(v, p) for v in rows[p]))

debts = [("D1", b.home, [(20000, 0, None)], 300), ("D2", b.card, [(5000, 0, None)], 300),
         ("D3", dict(b.card, pay=("fixed", 20000)), [(5000, 0, None), (100000, 11)], 300), ("D4", b.loan0, [(50000, 0, None)], 0),
         ("D5", dict(bal=100000000, apr=2400, pay=("minimum", 0)), [(50000, 0, None)], 300)]

if __name__ == "__main__":
    assert take_home(800000, 50000, 20000) == 583313 and take_home(500000, 0, 0) == 419917
    for name, data, pr, ch, h, seed, infl, gr, runs, block, pts in cases:
        base, d0, s0 = simulate(data, pr, {}, h, seed, infl, gr, runs, block)
        scen, d1, s1 = simulate(data, pr, ch, h, seed, infl, gr, runs, block)
        print("==", name, "\n  baseline debts", d0, "\n  scenario debts", d1)
        for p in pts:
            x, y = base[p], scen[p]; today = lambda v: [rnd(z / x["lvl"]) for z in v]
            gap = band([s - n for s, n in zip(y["net"], x["net"])]); nb, ns = band(x["net"]), band(y["net"])
            print(p, "take", x["take"], y["take"], "spare", x["spare"], y["spare"], "owed", x["owed"], y["owed"])
            print("   N base", nb, "scen", ns, "gap", gap, "short", x["short"], y["short"])
            print("   T base", today(nb), "scen", today(ns), "gap", today(gap))
            print("   N accounts", y["per"])
        first = lambda rows: next((r["p"] for r in rows if r["spare"] < 0), None)
        print("  first shortfall", first(base), first(scen), " monthly effect", monthly_effect(pr, ch, s1))
        for tag, rows, sch in (("baseline", base, s0), ("scenario", scen, s1)):
            p, lvl = h - 1, rows[-1]["lvl"]; today = lambda v: [rnd(z / lvl) for z in v]
            eq = [rnd(v * lvl) - (sch[d][p][3] if p < len(sch[d]) else 0) for v, d in pr["assets"] if d is not None]
            print("  end", tag, "equity N", eq, "T", today(eq), "accounts N", rows[-1]["per"], "T", [today(q) for q in rows[-1]["per"]])
            print("  interest by the end", tag, sum(r[0] for s in sch for r in s[:h]),
                  sum(rnd(r[0] / index(infl, q + 1)) for s in sch for q, r in enumerate(s[:h])))
    for name, d, extras, infl in debts:
        print("==", name); insight(d, extras, infl)
```
