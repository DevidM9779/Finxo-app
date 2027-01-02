# 008. Tasks

Each task is one red → green → refactor cycle, touches about 3 files or fewer (tests not counted) and ends with `pnpm check` green.
Order: glossary/ADR → engine and its schemas → db → worker → UI → e2e. There is no migration task, and no task modifies a protected file. T1 and T2 create new files in protected folders, which ADR 0016 allows.

`sampleProfile` and `profileArbitrary` come from spec 004, `starterProfile` from spec 006. C1–C3, D1–D5 and E1–E5 are the golden cases in plan.md "Tests". Reference for C and D: the independent script in the appendix of plan.md. For E: adding by hand.

- [x] **T1** [AC-33] Update the Glossary and draft ADR 0024
  - Test first: none (docs only).
  - Implement:
    - `docs/product.md` §3: add NetWorthGap, MonthlyEffect and DebtInsight, and change Change and Comparison, exactly as in spec.md.
    - `docs/decisions/0024-scenario-comparison-model.md`: the draft text from plan.md "ADR impact".
  - Done when: both files match spec.md and plan.md, no existing ADR is touched, and `pnpm check` is green.
  - Done: docs/product.md, docs/decisions/0024-scenario-comparison-model.md

- [x] **T2** [AC-1] Split a Projection into a timeline of amounts
  - Test first: `src/engine/scenario/timeline.test.ts`:
    - golden: the segments of C1–C3 (starts and amounts), and their ExtraPayments per Debt. Fixture: `src/engine/__fixtures__/scenarios.ts`, written once with all of C1–C3, D1–D5 and E1–E5, and both scripts named in its header;
    - property: the first segment starts at 0, starts rise, there is one per distinct start, and each amount is that of the latest Change that has started;
    - property: without Changes there is one segment, equal to the profile. Nothing is mutated.
  - Implement: `src/engine/scenario/timeline.ts`, `src/engine/__fixtures__/scenarios.ts`
  - Done when: tests pass.
  - Done: src/engine/scenario/timeline.ts (+ test), src/engine/**fixtures**/scenarios.ts

- [x] **T3** [AC-8, AC-10, AC-31] Check contributions against gross pay
  - Test first: `src/engine/scenario/findExcessContributions.test.ts`:
    - golden: E1–E5. Two Earners, only the second over → only that one;
    - property: the result is empty exactly when every segment parses with `FinancialProfileSchema`.
    - `src/schemas/profile.test.ts`: a profile whose Scenario breaks the rule is still valid. The existing tests pass unchanged.
  - Implement: `src/schemas/profile.ts` (export `excessDeductions`), `src/engine/scenario/findExcessContributions.ts`
  - Done when: tests pass, and the rule exists in one place.
  - Done: src/engine/scenario/findExcessContributions.ts (+ test), src/schemas/profile.ts (+ test)

- [x] **T4** [AC-1, AC-2, AC-3, EC-2, EC-3] Compute SpareCash with Changes
  - Test first: `src/engine/scenario/spareCash.test.ts` and `src/engine/profileInputs.test.ts`:
    - golden: SpareCash of C1–C3 at every sampled Period, on both sides, and the payoffs and interest of their Debts with ExtraPayments. Same reference;
    - property: a Change from Period q changes nothing before q, and one that sets the current amount changes nothing;
    - an ExtraPayment above what is owed only takes what is owed. An amount of 0 stops the Expense. A TaxOverride for federal tax stays as entered.
  - Implement: `src/engine/scenario/spareCash.ts`, `src/engine/profileInputs.ts`
  - Done when: tests pass, and golden P1–P5 pass without a change to their tests.
  - Done: src/engine/scenario/spareCash.ts (+ test), src/engine/profileInputs.ts (+ test), src/engine/scenario/timeline.ts

- [x] **T5** [AC-1, AC-6] Grow Accounts with contributions that change
  - Test first: `src/engine/growth/simulateAccounts.test.ts`:
    - golden: the brokerage and Roth IRA of C3, called with the fixture's SpareCash. Same reference;
    - property: contributions that repeat `monthlyContribution` change nothing. The Band over `netRuns` equals `net`;
    - an EmployerMatch follows the new contribution.
  - Implement: `src/engine/growth/simulateAccounts.ts`
  - Done when: tests pass, and golden G1–G11 pass without a change.
  - Done: src/engine/growth/simulateAccounts.ts (+ test)

- [x] **T6** [AC-3, AC-4, AC-5] Move the Projection into `simulateProfile`, with Changes
  - Test first: `src/engine/scenario/simulateProfile.test.ts`:
    - golden: the Scenario side of C2 and C3, every value in the fixture, both views. Same reference;
    - property: without Changes, `projection` equals `projectBaseline`, also when the profile stores a Scenario.
  - Implement: `src/engine/scenario/simulateProfile.ts`, `src/engine/scenario/projectBaseline.ts`
  - Done when: tests pass, and `projectBaseline.test.ts` and `runProjection.test.ts` pass without a change.
  - Done: src/engine/scenario/simulateProfile.ts (+ test), src/engine/scenario/projectBaseline.ts

- [x] **T7** [AC-7] Compute the MonthlyEffect
  - Test first: `src/engine/scenario/monthlyEffect.test.ts`:
    - golden: C1–C3. Same reference. Only lump sums, or no Changes → `null`;
    - property: with inflation and ContributionGrowth 0, no Debts and no lump sums, `leftOver` is the difference in SpareCash at that Period.
  - Implement: `src/schemas/comparison.ts` (`MonthlyEffectSchema`), `src/engine/scenario/monthlyEffect.ts`
  - Done when: tests pass, and nothing is rounded.
  - Done: src/schemas/comparison.ts, src/engine/scenario/monthlyEffect.ts (+ test), src/engine/scenario/spareCash.ts

- [x] **T8** [AC-4, AC-5, AC-6, EC-15, EC-16] Compare a Scenario with the Baseline
  - Test first: `src/engine/scenario/compareScenario.test.ts`:
    - golden: C2 and C3: NetWorthGap in both views, first Period with negative SpareCash, and both sides. Same reference;
    - property: every rule in plan.md "Property tests" about the NetWorthGap, including that no money appears or disappears;
    - a Scenario over gross pay throws.
  - Implement: `src/schemas/comparison.ts`, `src/schemas/projection.ts` (export `inBothViews`), `src/engine/scenario/compareScenario.ts`
  - Done when: tests pass, and every result parses with `ComparisonSchema`.
  - Done: src/schemas/comparison.ts, src/schemas/projection.ts, src/engine/scenario/compareScenario.ts (+ test)

- [x] **T9** [AC-24, AC-25, AC-26, AC-28, EC-7, EC-8, EC-13] Compute the DebtInsight
  - Test first: `src/engine/loans/debtInsight.test.ts`:
    - golden: D1–D5, every plan and sampled row, both views. Same reference;
    - property: interest + principal + extra = the payment of the DebtSchedule. Extra never delays the payoff or raises the interest. The totals equal those of `projectBaseline`;
    - `minimum` is `null` for an `amortized` Debt, and `withExtra` without ExtraPayments.
  - Implement: `src/schemas/debtInsight.ts`, `src/engine/loans/debtInsight.ts`, `src/engine/scenario/simulateProfile.ts` (use `inTodaysDollars`)
  - Done when: tests pass, and the engine passes its ESLint boundary.
  - Done: src/schemas/debtInsight.ts, src/engine/loans/debtInsight.ts (+ test), src/engine/scenario/simulateProfile.ts

- [x] **T10** [AC-14, AC-15, AC-16, EC-1, EC-17, EC-18, EC-19] Write Changes to the profile
  - Test first: `src/db/changeScenario.test.ts`:
    - the first Change creates "My scenario". Putting one with a known id replaces it in place. Removing all leaves an empty Scenario;
    - two Changes for the same amount and month are refused by the schema with the message of EC-1;
    - a new Account is stored with 0 and 0 and its EmployerMatch, plus the Change from Period 0;
    - property: every result is a valid profile, `removeChange` undoes `putChange`, and after `addAccountToScenario` the Net worth, Debts and Equity of `projectBaseline` are the same, also when a first `savings` Account replaces the pot.
  - Implement: `src/db/changeScenario.ts`
  - Done when: tests pass, and `PROFILE_SCHEMA_VERSION` is still 2.
  - Done: src/db/changeScenario.ts (+ test)

- [x] **T11** [AC-9, AC-10] Refuse a Save that exceeds gross pay
  - Test first:
    - `src/lib/saveEdit.test.ts` (new): a reason from `check` stops the save, and nothing is written. Without `check`, everything works as before.
    - `src/features/scenarios/contributionProblem.test.ts`: both sentences of spec.md for E2 and E3. An excess of the other Earner, or no excess → `null`.
  - Implement: `src/lib/saveEdit.ts`, `src/features/items/useSaveItem.ts`, `src/features/scenarios/contributionProblem.ts`
  - Done when: tests pass, and the check reads the profile inside the transaction.
  - Done: src/lib/saveEdit.ts (+ test), src/features/items/useSaveItem.ts, src/features/scenarios/contributionProblem.ts (+ test)

- [x] **T12** [AC-6, AC-11, EC-21] Run the Comparison in the worker
  - Test first:
    - `src/workers/runComparison.test.ts`: golden C1 on the bundled HistoricalReturns, both views. Same reference. Invalid input throws a Zod error, and an amount that is too large gives `too-large`.
    - `src/workers/projectionClient.test.ts`: `startComparison` stops its worker after the result, on `cancel()` and on an error.
  - Implement: `src/workers/runComparison.ts`, `src/workers/projection.worker.ts`, `src/workers/projectionClient.ts`
  - Done when: tests pass, and `pnpm build` still writes one worker file.
  - Done: src/workers/runComparison.ts (+ test), src/workers/projection.worker.ts, src/workers/projectionClient.ts (+ test)

- [x] **T13** [AC-11, EC-20, EC-21] Keep the Comparison up to date
  - Test first: `src/features/scenarios/useComparison.test.tsx`: "estimating", then "ready". A new Change gives "updating" with the old result and its own profile. A second change or leaving cancels. "too-large", "failed" and `retry`.
  - Implement: `src/features/projections/useSimulation.ts`, `src/features/projections/useProjection.ts`, `src/features/scenarios/useComparison.ts`
  - Done when: tests pass, and `useProjection.test.tsx` passes without a change.
  - Done: src/features/projections/useSimulation.ts, src/features/projections/useProjection.ts, src/features/scenarios/useComparison.ts (+ test)

- [x] **T14** [AC-14, EC-2, EC-6] Turn Changes into form values and back
  - Test first: `src/features/scenarios/changeForms.test.ts`:
    - property: every generated Change survives the round trip for its Start month;
    - every value and message of EC-2 and EC-6. "From the start" gives Period 0, and "Until the debt is paid off" stores no `untilPeriod`.
  - Implement: `src/features/scenarios/changeForms.ts`
  - Done when: tests pass, and no `Date` is used.
  - Done: src/features/scenarios/changeForms.ts (+ test)

- [x] **T15** [AC-13, EC-4, EC-5, EC-14, EC-23] List the Changes
  - Test first: `src/features/scenarios/changeRows.test.ts` and `ChangeList.test.tsx`:
    - the rows of `sampleProfile`'s Scenario, a lump sum, and one with a last month;
    - the notes of EC-4 and EC-5. The buttons of AC-13, and which are missing without Debts, Expenses or Accounts, with only paid-off Debts, and at both limits;
    - "Remove all changes" asks first, and isn't there without Changes.
  - Implement: `src/features/scenarios/changeRows.ts`, `src/features/scenarios/ChangeList.tsx`, `src/features/scenarios/scenarioStore.ts`
  - Done when: tests pass.
  - Done: src/features/scenarios/changeRows.ts, ChangeList.tsx, scenarioStore.ts (+ tests)

- [x] **T16** [AC-14, AC-15, EC-9, EC-22] Add the extra payment form
  - Test first: `src/features/scenarios/ExtraPaymentForm.test.tsx`:
    - saves a monthly and a one-time ExtraPayment, from the start and from a later month, with and without an end;
    - editing shows the Debt in the title and keeps the id. Remove works in one tap. Paid-off Debts aren't offered. Closing after a change asks first.
  - Implement: `src/features/scenarios/ExtraPaymentForm.tsx`, `src/features/scenarios/StartFields.tsx`, `src/features/items/ItemFormFrame.tsx`
  - Done when: tests pass, and the existing item form tests pass without a change.
  - Done: src/features/scenarios/ExtraPaymentForm.tsx (+ test), StartFields.tsx, useRemoveChange.ts, src/features/items/ItemFormFrame.tsx

- [x] **T17** [AC-9, AC-14, EC-1, EC-2, EC-20] Add the forms for Expenses and contributions
  - Test first: `src/features/scenarios/AmountChangeForm.test.tsx` and `ChangeSheets.test.tsx`:
    - both show the current amount and save a new one, also 0;
    - a contribution over gross pay, alone and together with another Change, shows the message at the amount and saves nothing. So does the message of EC-1;
    - an open form closes when its Change is gone.
  - Implement: `src/features/scenarios/AmountChangeForm.tsx`, `src/features/scenarios/ChangeSheets.tsx`
  - Done when: tests pass.
  - Done: src/features/scenarios/AmountChangeForm.tsx, ChangeSheets.tsx (+ tests)

- [x] **T18** [AC-16, EC-14, EC-17] Add an Account in a Scenario
  - Test first: `src/features/items/AccountForm.test.tsx`:
    - with `forScenario` there is no balance field, and a `savings` Account has no allocation field and is all cash. A contribution of 0 is refused, and one over gross pay too;
    - a 401(k) with an EmployerMatch is saved as one Account with 0 and 0 and one Change;
    - without `forScenario`, nothing changes.
  - Implement: `src/features/items/AccountForm.tsx`, `src/features/items/accountFormSchema.ts`, `src/features/scenarios/ChangeSheets.tsx`
  - Done when: tests pass.
  - Done: src/features/items/AccountForm.tsx (+ test), accountFormSchema.ts, ItemFormFrame.tsx, src/features/scenarios/ChangeSheets.tsx, changeForms.ts, src/lib/dollarInput.ts

- [x] **T19** [AC-18, AC-20, AC-21, EC-7, EC-15] Write the sentences of the Comparison
  - Test first: `src/features/scenarios/comparisonText.test.ts`:
    - the MonthlyEffect of C1 with both lines, one that is positive, and one of 0;
    - the Shortfall lines of C2 (March 2027, not without the Changes) and C3 (also without them), and none for C1;
    - "9 years sooner", years and months, one month, "No change", and only paid off with the extra payment (D5);
    - no sentence contains "will" or "guaranteed".
  - Implement: `src/features/scenarios/comparisonText.ts`
  - Done when: tests pass, and the text matches spec.md "Copy".
  - Done: src/features/scenarios/comparisonText.ts (+ test), src/features/projections/projectionText.ts (emptyAccountText)

- [x] **T20** [AC-17, AC-22, AC-32, EC-15, EC-16] Compare Net worth
  - Test first: `src/features/scenarios/NetWorthComparison.test.tsx`:
    - for C1: the two columns, the NetWorthGap with its signs and labels, and a table with 29 rows. "Nominal" changes all of them;
    - a negative NetWorthGap has minus signs. The chart is hidden from the accessibility tree.
  - Implement: `src/features/scenarios/NetWorthComparison.tsx`, `src/features/projections/BandChart.tsx`
  - Done when: tests pass, and the Baseline's screen looks the same.
  - Done: src/features/scenarios/NetWorthComparison.tsx (+ test), src/features/projections/BandChart.tsx, src/lib/format.ts

- [x] **T21** [AC-18, AC-19, EC-7, EC-15, EC-23] Compare Debts, Equity and Accounts
  - Test first: `DebtsComparison.test.tsx`, `EquityComparison.test.tsx` and `AccountsComparison.test.tsx` in `src/features/scenarios/`:
    - for C1: every value of AC-18 and AC-19 in both views. HSA and Roth IRA aren't listed;
    - each part is missing when it has nothing to show, and each Debt links to `/debt/:debtId`.
  - Implement: the three components
  - Done when: tests pass.
  - Done: src/features/scenarios/{DebtsComparison,EquityComparison,AccountsComparison}.tsx (+ tests), SideLines.tsx

- [x] **T22** [AC-10, AC-12, AC-13, AC-22, AC-23, EC-20, EC-21] Put "Try changes" together
  - Test first: `src/features/scenarios/ScenarioScreen.test.tsx` and `src/app/App.test.tsx`:
    - no profile → `/start`. Invalid data, no Changes, no birth year, a reached target age and old balances each show their text or form;
    - for `sampleProfile`: the Changes, "Estimating…", then every part and the Assumptions with the line about ExtraPayments. Saving a Change shows "Updating…" and then the new result;
    - over gross pay: the sentence of AC-10, no Comparison and no run. Lowering the contribution brings it back;
    - the links on the other three screens.
  - Implement: `src/features/scenarios/ScenarioScreen.tsx`, `src/app/App.tsx`, `src/features/projections/AssumptionsSection.tsx`, and one link each in `SankeyScreen.tsx`, `NumbersScreen.tsx` and `ProjectionScreen.tsx`
  - Done when: tests pass.
  - Done: src/features/scenarios/ScenarioScreen.tsx (+ test), src/app/App.tsx (+ test), AssumptionsSection.tsx, ProjectionScreen.tsx, SankeyScreen.tsx, NumbersScreen.tsx

- [x] **T23** [AC-25, AC-29, EC-7, EC-8] Turn a DebtInsight into points and sentences
  - Test first: `src/features/debts/debtPoints.test.ts` and `debtText.test.ts`:
    - D1 has points for December 2026, each December and November 2056. Property: points are in order, start with Period 0 and end with the last payment;
    - the sentences of AC-25 for D1 with and without extra, D4 without interest, and D5 without a payoff. The Assumptions for a loan and a card, in both views.
  - Implement: `src/features/debts/debtPoints.ts`, `src/features/debts/debtText.ts`
  - Done when: tests pass, and the text matches spec.md "Copy".
  - Done: src/features/debts/{debtPoints,debtText}.ts (+ tests)

- [x] **T24** [AC-24, AC-26, AC-29, AC-32, EC-9, EC-10, EC-13, EC-23] Show what a Debt costs
  - Test first: `src/features/debts/DebtScreen.test.tsx`:
    - D1 and D2 with the values of AC-24 and AC-26, D3 with three columns, both views, and "Show as a table";
    - a balance of 0, an unknown id, no profile and invalid data.
  - Implement: `src/features/debts/DebtScreen.tsx`, `src/features/debts/PaymentsChart.tsx`, `src/features/debts/BalanceChart.tsx` (and the row label in `PointsTable.tsx`, the route in `App.tsx`)
  - Done when: tests pass, and each control is at least 44px tall.
  - Done: src/features/debts/{DebtScreen,PaymentsChart,BalanceChart,ChartLegend}.tsx (+ test), PointsTable.tsx, App.tsx, comparisonText.ts

- [x] **T25** [AC-27, AC-28, EC-2, EC-11, EC-12] Follow the extra payment live, and save it
  - Test first: `src/features/debts/DebtScreen.test.tsx`:
    - typing 200 changes the payoff to November 2047 and the interest to $122,292, and writes nothing. "abc" shows the message and keeps the last figures;
    - the field starts with the Scenario's amount, and a lump sum on the Debt is listed and counted;
    - "Add", "Update" and "Remove" each store the right Change and go to `/scenario`, where payoff and interest are the same.
  - Implement: `src/features/debts/DebtScreen.tsx`, `src/features/debts/ExtraField.tsx`
  - Done when: tests pass.
  - Done: src/features/debts/{DebtScreen,ExtraField}.tsx, extraAmount.ts (+ DebtScreen test)

- [x] **T26** [AC-30, EC-9] Start from the Sankey and the Projection
  - Test first: `src/features/sankey/NodeSheet.test.tsx`, `SankeyScreen.test.tsx` and `src/features/projections/DebtsSection.test.tsx`:
    - "Try a change" on a Debt, an Account, and an ExpenseCategory with one and with two Expenses opens the right form, and a Save goes to `/scenario`;
    - not on benefit premiums, income, taxes or a paid-off Debt. "What this debt costs" goes to `/debt/:debtId`, also from the Projection.
  - Implement: `src/features/sankey/NodeSheet.tsx`, `src/features/sankey/SankeyScreen.tsx`, `src/features/projections/DebtsSection.tsx`
  - Done when: tests pass, and the FlowGraph doesn't change.
  - Done: src/features/sankey/{NodeSheet,SankeyScreen}.tsx, nodeItems.ts (+ tests), src/features/projections/DebtsSection.tsx (+ test)

- [x] **T27** [AC-9, AC-10, AC-12, AC-16, AC-17, AC-27, AC-28, AC-31, AC-32] Test the journey end to end
  - Test first: `tests/e2e/scenario.spec.ts`, with the real worker, on every project:
    - quick start, add a mortgage, open its Node, see what it costs, type an extra payment, add it to the scenario, and see "sooner" and the NetWorthGap. Then change an Expense, add a 401(k), be refused above gross pay, lower gross pay in "Your numbers", and see the Comparison pause and come back;
    - `/scenario`, `/debt/:debtId` and every form at 375px and 320px: no sideways scrolling, and touch areas of at least 44px;
    - no request goes to another origin.
  - Implement: only what the tests still show to be missing.
  - Done when: `pnpm check`, `pnpm build` and `pnpm test:e2e` are green.
  - Done: tests/e2e/scenario.spec.ts
