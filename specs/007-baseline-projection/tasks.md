# 007. Tasks

Each task is one red → green → refactor cycle, touches about 3 files or fewer (tests not counted) and ends with `pnpm check` green.
Order: glossary/ADR → schemas → db → engine → worker → UI → e2e. There is no migration task, and no task modifies a protected file. T1 and T5 create new files in protected folders, which ADR 0016 allows.

`sampleProfile` and `profileArbitrary` come from spec 004, `starterProfile` from spec 006. P1–P5 are the golden cases in plan.md "Tests". Reference for all of them: the independent script in the appendix of plan.md.

- [x] **T1** [AC-30] Update the Glossary and draft ADR 0023
  - Done: docs/product.md, docs/decisions/0023-baseline-projection-model.md (Proposed)
  - Test first: none (docs only).
  - Implement:
    - `docs/product.md` §3: add SpareCash, SpareCashAccount and UncoveredShortfall, and change Horizon, ContributionGrowth, Asset, Net worth and Assumptions, exactly as in spec.md. §7: strike through "Asset value over time" and "Social Security", each "Resolved by ADR 0023" with one sentence, like the resolved ones there.
    - `docs/decisions/0023-baseline-projection-model.md`: the draft text from plan.md "ADR impact".
  - Done when: both files match spec.md and plan.md, no existing ADR is touched, and `pnpm check` is green.

- [x] **T2** [AC-26, AC-28, EC-11] Store the SpareCashAccount
  - Test first:
    - `src/schemas/profile.test.ts`: a profile without the field parses to an equal profile, without the field. An existing Account's id is accepted, whatever its type. An unknown id gives the message of EC-11 at `assumptions.spareCashAccountId`.
    - `src/db/backup.test.ts`: a version 2 Backup without the field is read as before, and one with the field survives a round trip.
  - Implement: `src/schemas/profile.ts`, `src/schemas/__fixtures__/profileArbitrary.ts`
  - Done when: tests pass, and `PROFILE_SCHEMA_VERSION` is still 2.
  - Done: src/schemas/profile.ts, src/schemas/__fixtures__/profileArbitrary.ts, profile.test.ts, backup.test.ts

- [x] **T3** [AC-5, AC-27, EC-10] Find and remove the SpareCashAccount
  - Test first:
    - `src/db/removeFromProfile.test.ts`: `removeAccount` drops the field when it points to that Account and keeps it otherwise. The same holds for `removeEarner` with `'remove'`. Property: removing any Account of any valid profile gives a valid profile.
    - `src/engine/scenario/spareCashAccount.test.ts`: chosen `savings` or `brokerage` → that one. Nothing chosen → the first `savings` Account. A chosen `ira` → the default (EC-10). Only a `brokerage` Account and nothing chosen → `null`. Golden: P1–P5 in plan.md give `null`, `null`, `savings`, `savings` and `brokerage`, written out in the test, because the fixture comes in T5. Property: the result is `null` or a `savings` or `brokerage` Account of the profile, and `null` never while there is a `savings` Account.
    - `src/features/items/removalEffects.test.ts`: the sentence names the next Account, or "Cash savings (simulated)". Other Accounts don't get it.
  - Implement: `src/db/removeFromProfile.ts`, `src/engine/scenario/spareCashAccount.ts`, `src/features/items/removalEffects.ts`
  - Done when: tests pass.
  - Done: src/db/removeFromProfile.ts, src/engine/scenario/spareCashAccount.ts, src/features/items/removalEffects.ts, src/lib/itemNames.ts (pot name), tests

- [x] **T4** [AC-1, AC-11, EC-1, EC-2] Compute the Horizon and later months
  - Test first: `src/engine/scenario/projectionHorizon.test.ts` and `src/engine/startMonth/addMonths.test.ts`:
    - golden: the six rows of AC-1 and the months in plan.md. Reference: calendar arithmetic, also computed with Python;
    - property: the last month of an uncapped Horizon is December of birth year + target age, and the result is `null` or 1–600;
    - property: `monthsBetween(m, addMonths(m, n)) = n`.
  - Implement: `src/engine/scenario/projectionHorizon.ts`, `src/engine/startMonth/addMonths.ts`
  - Done when: tests pass without `Date`.
  - Done: src/engine/scenario/projectionHorizon.ts, src/engine/startMonth/addMonths.ts, tests

- [x] **T5** [AC-2, AC-3, AC-4, EC-8, EC-9] Compute SpareCash for every Period
  - Test first: `src/engine/scenario/spareCash.test.ts`:
    - golden: SpareCash of P1–P5 at every sampled Period. Fixture: `src/engine/__fixtures__/projections.ts`, written once with all of P1–P5 and the script in its header;
    - property: Period 0 = Unallocated − Shortfall of `buildFlowGraph`, for every profile;
    - property: with no inflation and no ContributionGrowth, SpareCash only changes when a Debt payment changes, and by exactly that amount;
    - Take-home pay below 0 gives negative SpareCash.
  - Implement: `src/engine/scenario/spareCash.ts`, `src/engine/__fixtures__/projections.ts`
  - Done when: tests pass, and taxes, payments and the pre-tax rule come from the existing functions.
  - Done: src/engine/scenario/spareCash.ts, spareCash.test.ts, the golden file projections.ts (new, verified against the reference script)

- [x] **T6** [AC-14] Move the growth loop into `simulateAccounts`
  - Test first: `src/engine/growth/simulateAccounts.test.ts`: property: without a cash flow, `projection` equals `simulateGrowth`, `net` equals the total's Nominal Bands, and the UncoveredShortfall is 0. `src/schemas/growth.test.ts`: `SignedBandSchema` accepts −3 / 0 / 5 and rejects 5 / 0 / −3.
  - Implement: `src/engine/growth/simulateAccounts.ts`, `src/engine/growth/simulateGrowth.ts`, `src/schemas/growth.ts` (`SignedBandSchema`, `SeedSchema`)
  - Done when: golden G1–G11 pass without a change to their tests or fixture.
  - Done: src/engine/growth/simulateAccounts.ts, simulateGrowth.ts, src/schemas/growth.ts, tests

- [x] **T7** [AC-5, AC-6, AC-7] Let money flow into and out of one Account
  - Test first: `src/engine/growth/simulateAccounts.test.ts`:
    - golden: the Accounts and UncoveredShortfall of P2, P3, P4 and P5, called with the SpareCash of the fixture. Same reference;
    - an Account below 0 doesn't grow, and is paid back before it grows again;
    - property: a cash flow of zeros changes nothing, and other Accounts never change;
    - property: with 0% returns, the Account − UncoveredShortfall = starting balance + everything that flowed in or out.
  - Implement: `src/engine/growth/simulateAccounts.ts`
  - Done when: tests pass, and each money amount is still rounded once per Period.
  - Done: src/engine/growth/simulateAccounts.ts, simulateAccounts.test.ts

- [x] **T8** [AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, EC-3, EC-4, EC-5, EC-6, EC-7, EC-12] Project the Baseline
  - Test first: `src/schemas/projection.test.ts`: a negative Net worth is valid, a negative Account isn't. `src/engine/scenario/projectBaseline.test.ts`:
    - golden: P2–P5, every value in the fixture, both views. Same reference;
    - a Debt with balance 0 has 0 Periods to payoff and no interest. A payment just above the interest (debt G21) gives `null`;
    - 20 `ira` Accounts and nothing chosen → 21 Account series, the last with `accountId: null`;
    - property: every rule in plan.md "Property tests" that is about the whole Projection, including that no money appears or disappears;
    - property: a stored Scenario doesn't change the result.
  - Implement: `src/schemas/projection.ts`, `src/engine/scenario/projectBaseline.ts`
  - Done when: tests pass, and the engine passes its ESLint boundary.
  - Done: src/schemas/projection.ts, src/engine/scenario/projectBaseline.ts, tests

- [x] **T9** [AC-8, AC-15, EC-13, EC-14] Run it in a worker
  - Test first:
    - `src/workers/runProjection.test.ts`: golden P1 on the bundled HistoricalReturns, both views. Same reference. Invalid input throws a Zod error, and an amount that is too large gives `too-large`.
    - `src/workers/projectionClient.test.ts`, with a fake `Worker`: the worker is terminated after the result and on `cancel()`. An `error` event rejects the promise.
  - Implement: `src/workers/runProjection.ts`, `src/workers/projection.worker.ts`, `src/workers/projectionClient.ts`
  - Done when: tests pass, and `pnpm build` writes a separate worker file.
  - Done: src/workers/runProjection.ts, projection.worker.ts, projectionClient.ts, tests. The separate worker file in pnpm build is checked after T17 wires the client in

- [x] **T10** [AC-18, AC-23, EC-2, EC-7] Turn a Projection into chart points
  - Test first:
    - `src/features/projections/chartPoints.test.ts`: P1 gives 29 points, from today (17,100,000) to December 2053 at age 67. Horizon 1 gives 2 points, and a capped Horizon ends in November 2076. Property: points are in order, and the last one is the last Period.
    - `src/lib/format.test.ts`: `formatWholeDollars` gives "$1,956,514" and "-$5,805", and `formatCompactDollars` gives "$2M".
  - Implement: `src/features/projections/chartPoints.ts`, `src/lib/format.ts`
  - Done when: tests pass.
  - Done: src/features/projections/chartPoints.ts, src/lib/format.ts, tests

- [x] **T11** [AC-20, AC-24, EC-2, EC-4, EC-5, EC-8] Write the sentences that depend on data
  - Test first: `src/features/projections/projectionText.test.ts`:
    - the SpareCash line for P1 and P2, both Shortfall lines for P5 (September 2027 for the median), and none at exactly 0. When only the p90 is above 0, "could be empty by";
    - payoffs: before and after the Horizon, already paid off, and not within 50 years. All Debts: the latest month, or none;
    - no sentence contains "will" or "guaranteed".
  - Implement: `src/features/projections/projectionText.ts`
  - Done when: tests pass, and the text matches spec.md "Copy".
  - Done: src/features/projections/projectionText.ts, projectionText.test.ts

- [x] **T12** [AC-15, AC-22, EC-13, EC-14, EC-15] Keep the Projection up to date
  - Test first: `src/features/projections/useProjection.test.tsx`:
    - "estimating", then "ready". A new profile gives "updating" with the old result and its own profile, then the new one;
    - a second change cancels the first run, and leaving the screen cancels too;
    - "too-large" and "failed", and `retry` starts again;
    - changing the view in the store starts no new run.
  - Implement: `src/features/projections/useProjection.ts`, `src/features/projections/projectionStore.ts`
  - Done when: tests pass, and the store holds no profile data.
  - Done: src/features/projections/useProjection.ts, projectionStore.ts, projectionClient.ts (rejects if the worker cannot start), tests

- [x] **T13** [AC-18, AC-19, AC-22, AC-23, AC-29, EC-7, EC-21] Show Net worth
  - Test first: `src/features/projections/NetWorthSection.test.tsx` and `ViewToggle.test.tsx`:
    - for P1: today, the sentence and three amounts of AC-18, the parts at the end, and a table with 29 rows. "Nominal" changes all of them;
    - the UncoveredShortfall row appears only when its p90 is above 0;
    - the chart is hidden from the accessibility tree, and the table isn't.
  - Implement: `src/features/projections/NetWorthSection.tsx`, `BandChart.tsx`, `PointsTable.tsx`, `ViewToggle.tsx`
  - Done when: tests pass, and each control is at least 44px tall.
  - Done: NetWorthSection.tsx, BandChart.tsx, PointsTable.tsx, ViewToggle.tsx, chartAxis.ts, styles.ts, tests

- [x] **T14** [AC-20, AC-21, EC-3, EC-4, EC-5, EC-6] Show Debts, Equity and Accounts
  - Test first: `DebtsSection.test.tsx`, `EquitySection.test.tsx` and `AccountsSection.test.tsx` in `src/features/projections/`:
    - for P1: both payoffs and interests in both views, Equity from $125,000 to $307,749, four Accounts including "Cash savings (simulated)", and the interest paid by the end of the Horizon;
    - each section is missing when it has nothing to show, and negative Equity has its minus sign;
    - an Asset without a linked Debt isn't listed under Equity.
  - Implement: `src/features/projections/DebtsSection.tsx`, `EquitySection.tsx` (with `EquityChart.tsx`), `AccountsSection.tsx`
  - Done when: tests pass.
  - Done: DebtsSection.tsx, EquitySection.tsx, EquityChart.tsx, AccountsSection.tsx, projectionText.ts (endText), tests

- [x] **T15** [AC-25, AC-26, EC-1, EC-16, EC-17] Turn Assumptions into form values and back
  - Test first: `src/features/projections/assumptionsFormSchema.test.ts`:
    - property: the Assumptions and birth year of every generated profile survive the round trip;
    - every value and message of EC-16 and EC-17, and the message of EC-1 on the target age;
    - "Same as inflation" and "Automatic" store no field.
  - Implement: `src/features/projections/assumptionsFormSchema.ts`
  - Done when: tests pass, and every range comes from the domain schemas.
  - Done: assumptionsFormSchema.ts, assumptionsFormSchema.test.ts

- [x] **T16** [AC-17, AC-25, AC-26, EC-20] Add the birth year form and the Assumptions
  - Test first: `BirthYearForm.test.tsx`, `AssumptionsForm.test.tsx` and `AssumptionsSection.test.tsx` in `src/features/projections/`:
    - saving 1986 stores the birth year and keeps everything else;
    - changing only inflation keeps a target age that another tab changed in the meantime;
    - the SpareCashAccount field offers "Automatic" and only `savings` and `brokerage` Accounts;
    - closing after a change asks first;
    - the list has every Assumption in spec.md "Copy", with the stored values and the data sources.
  - Implement: `src/features/projections/BirthYearForm.tsx`, `AssumptionsForm.tsx`, `AssumptionsSection.tsx`
  - Done when: tests pass, and every write goes through `saveEdit()`.
  - Done: BirthYearForm.tsx, AssumptionsForm.tsx, AssumptionsSection.tsx, tests

- [x] **T17** [AC-16, AC-17, AC-24, EC-1, EC-13, EC-14, EC-15, EC-18, EC-19] Put the screen together
  - Test first: `src/features/projections/ProjectionScreen.test.tsx` and `src/app/App.test.tsx`:
    - no profile → `/start`; invalid data → its message; no birth year → only the form; a reached target age → its message and button;
    - "Estimating…", then every section for `sampleProfile`. "Updating…" while the old one stays;
    - "Try again" after a failure, and the message for a too-large amount;
    - in March 2027 the "Update balances" line appears, and its sheet opens;
    - the Sankey and "Your numbers" link here, and this screen links to both.
  - Implement: `src/features/projections/ProjectionScreen.tsx`, `src/app/App.tsx`, the links in `src/features/sankey/SankeyScreen.tsx` and `src/features/items/NumbersScreen.tsx`
  - Done when: tests pass.
  - Done: ProjectionScreen.tsx, App.tsx, SankeyScreen.tsx, NumbersScreen.tsx, tests

- [x] **T18** [AC-15, AC-16, AC-17, AC-22, AC-25, AC-28, AC-29] Test the journey in a browser
  - Test first: `tests/e2e/projection.spec.ts`, on all three projects:
    - quick start with `starterProfile` → "See your future" → birth year 1986 → a Net worth Band until the end of 2053, from the real worker, with the $2,698.67 line;
    - add the mortgage of spec 006, AC-12 → "Paid off in November 2056";
    - switch to Nominal: the interest shows $231,677. Reload: the birth year is still stored;
    - change the target age to 60 → "By the end of 2046";
    - nothing scrolls sideways at 375px and 320px, controls are at least 44px tall, and no request leaves the site.
  - Implement: only fixes that the journey shows are needed.
  - Done when: `pnpm test:e2e` and `pnpm check` are green.
  - Done: tests/e2e/projection.spec.ts (39 tests pass on all three projects)
