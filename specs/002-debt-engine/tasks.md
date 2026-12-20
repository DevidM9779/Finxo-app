# 002. Tasks

Each task is one red → green → refactor cycle, touches about 3 files or fewer and ends with `pnpm check` green.
Order: glossary/ADR → schemas → engine. This spec has no db, worker, UI or e2e tasks.

Golden IDs refer to `src/engine/__fixtures__/debts.ts` (created in T6). Its reference is the Python `fractions` script in plan.md's Appendix, plus the published payment benchmarks listed in plan.md "Tests".

- [x] **T1** [AC-18] Add the Glossary terms and draft ADR 0018
  - Done: `docs/product.md`, `docs/decisions/0018-debt-simulation-model.md` (plan.md ADR draft aligned to "at most n Periods", per EC-18)
  - Test first: none (docs only).
  - Implement:
    - `docs/product.md`: add **LoanType** (under Debt, in "The profile"), **MinimumPayment**, **ExtraPayment** and **DebtSchedule** to §3 Glossary with the exact definitions from spec.md. ExtraPayment and DebtSchedule go under "Simulation".
    - `docs/decisions/0018-debt-simulation-model.md`: the draft text from plan.md "ADR impact", with `Status: Proposed`.
  - Done when: both files match spec.md/plan.md, no existing ADR is touched, and `pnpm check` is green.

- [x] **T2** [AC-17, EC-16] Add `PositiveCentsSchema`
  - Done: `src/schemas/money.ts`, `src/schemas/money.test.ts`
  - Test first: `src/schemas/money.test.ts`: accepts 1 and 2⁵³ − 1. Rejects 0, −1, 1.5, `'100'` and NaN.
  - Implement: `src/schemas/money.ts`
  - Done when: tests pass, and `CentsSchema` and `NonNegativeCentsSchema` are unchanged.

- [x] **T3** [AC-17, EC-16] Add `PeriodSchema` and `HorizonSchema`
  - Done: `src/schemas/period.ts`, `src/schemas/period.test.ts`
  - Test first: `src/schemas/period.test.ts`: `PeriodSchema` accepts 0 and 599 and rejects −1, 600 and 1.5. `HorizonSchema` accepts 1 and 600 and rejects 0, 601 and 2.5.
  - Implement: `src/schemas/period.ts`
  - Done when: tests pass, and the file imports only `zod`.

- [x] **T4** [AC-6, AC-17, EC-9, EC-16] Add the Debt input schemas
  - Done: `src/schemas/debt.ts`, `src/schemas/debt.test.ts` (`MAX_HORIZON_PERIODS` exported from `src/schemas/period.ts` and reused)
  - Test first: `src/schemas/debt.test.ts`:
    - `aprBps` accepts 0 and 9,999 and rejects 10,000, −1 and 5.5.
    - `loanType` accepts the 3 values and rejects `'heloc'`. `form` rejects `'installment'`.
    - `remainingTermMonths` accepts 1 and 600 and rejects 0 and 601.
    - `monthlyPayment` 0 is rejected, for both the `fixed` plan and `payment` terms.
    - AC-6: balance 20,000,000 at 600 bps with `payment` 100,000 is rejected on path `['paymentTerms', 'monthlyPayment']` with "This payment doesn't cover the monthly interest.", and 100,001 is accepted.
    - Tie boundary: balance 150 at 1,200 bps (interest 1.5 → 2): payment 2 is rejected, 3 is accepted.
    - Balance 0 with `payment` 1 is accepted.
  - Implement: `src/schemas/debt.ts` (`AprBpsSchema`, `LoanTypeSchema`, `RevolvingPaymentPlanSchema`, `AmortizedPaymentTermsSchema`, `RevolvingDebtSchema`, `AmortizedDebtSchema` with the exact BigInt refine, `DebtSchema` and the `z.infer` types)
  - Done when: tests pass, there are no hand-written interfaces, and the schema imports nothing from `@/engine` except via `@/schemas/money`.

- [x] **T5** [AC-16, AC-17, EC-15, EC-16] Add the ExtraPayment, simulation input and DebtSchedule schemas
  - Done: `src/schemas/debt.ts`, `src/schemas/debt.test.ts`
  - Test first: `src/schemas/debt.test.ts`:
    - `recurring` accepts `untilPeriod` = `fromPeriod`, accepts a missing `untilPeriod`, and rejects `untilPeriod` < `fromPeriod` (EC-15).
    - `lump-sum` rejects `atPeriod` 600 and `amount` 0. `kind: 'monthly'` is rejected.
    - `DebtSimulationInputSchema` defaults a missing `extraPayments` to `[]`, and rejects `horizonPeriods` 0 and 601.
    - `DebtScheduleSchema` accepts `periodsToPayoff: null` and `rows: []`, and rejects a negative `endBalance` and 601 rows.
  - Implement: `src/schemas/debt.ts` (`ExtraPaymentSchema`, `DebtSimulationInputSchema`, `DebtScheduleRowSchema`, `DebtScheduleSchema` and types)
  - Done when: tests pass.

- [x] **T6** [AC-1–AC-15, EC-1–EC-18] Add the golden fixture. **⚠ needs approval** (`src/engine/__fixtures__/**`)
  - Done: `src/engine/__fixtures__/debts.ts` (approved; copied by the user from the generated file), `src/engine/loans/fixture.test.ts`, deleted `src/engine/loans/.gitkeep`
  - Test first: `src/engine/loans/fixture.test.ts`:
    - every `debtGoldenCases` input parses with `DebtSimulationInputSchema`, and IDs G1–G25 are unique;
    - for every case with `periodsToPayoff` ≠ null, `totalPaid` = balance + `totalInterest`;
    - every `scheduledPaymentBenchmarks` entry has positive integers.
  - Implement:
    - `src/engine/__fixtures__/debts.ts`: `scheduledPaymentBenchmarks` (5 entries), and `debtGoldenCases` G1–G25 with raw inputs, sampled rows (0, 1, final, and any row named in plan.md) and summaries, exactly as in plan.md "Tests".
    - The header holds the sources (annuity formula, published benchmarks), the Appendix script verbatim, the units, and the note about calculators that don't round interest monthly.
    - Delete `src/engine/loans/.gitkeep`.
  - Done when: approval is given, tests pass, and every value matches the reference script's output.

- [x] **T7** [EC-4, EC-11] Add `ratioForRounding`
  - Done: `src/engine/loans/ratioForRounding.ts`, `src/engine/loans/ratioForRounding.test.ts`
  - Test first: `src/engine/loans/ratioForRounding.test.ts`:
    - property: for random n ∈ [0, 2⁶⁰) and d ∈ [1, 2⁴⁰), with q = n / d < 2⁵¹, `roundCents(ratioForRounding(n, d))` equals an independent BigInt half-away-from-zero rounding;
    - golden: the G14 tie (180,000n / 120,000n → 1.5 → 2), the G1 Period 0 interest (12,000,000,000n / 120,000n → 100,000), and the ADR 0015 examples 5/2 → 3 and 24,999/10,000 → 2;
    - `RangeError` for d = 0, n < 0, and a quotient > 2⁵¹ − 1.
  - Implement: `src/engine/loans/ratioForRounding.ts`
  - Done when: tests pass, and the function contains no `Math.round` (it only buckets; `roundCents` rounds).

- [x] **T8** [AC-1, EC-4] Add `periodInterest`
  - Done: `src/engine/loans/interest.ts`, `src/engine/loans/interest.test.ts`
  - Test first: `src/engine/loans/interest.test.ts`:
    - property: interest ≥ 0; non-decreasing in balance and in APR; 0 when a = 0 or B = 0; equals the BigInt-rounded B·a/120,000 for B up to 1,000,000,000;
    - golden: G1 rows 0/1 (100,000; 99,900), G2 row 0 (10,417), G3 row 0 (13,750), G14 (2, a tie), G23 row 0 (83,325,000).
  - Implement: `src/engine/loans/interest.ts`
  - Done when: tests pass.

- [x] **T9** [AC-2, AC-4, EC-1, EC-3, EC-10, EC-11, EC-18] Add `scheduledPayment`, including 0% APR
  - Done: `src/engine/loans/scheduledPayment.ts`, `src/engine/loans/scheduledPayment.test.ts` (`CENT_BPS_PER_MONTHLY_CENT` exported from `interest.ts`)
  - Test first: `src/engine/loans/scheduledPayment.test.ts`:
    - property, EC-1: for `aprBps` 0 and every n in 1–600 with random B, no throw, the result equals the BigInt-rounded B/n, and |n × payment − B| ≤ n/2;
    - property: for a > 0, interest(B, a) ≤ payment ≤ B + interest(B, a). It is non-increasing in n and non-decreasing in a. For n = 1 it equals B + interest(B, a);
    - golden: all 5 `scheduledPaymentBenchmarks` (119,910; 59,955; 199,591; 47,178; 32,558), G4 27,778, G5 142,857, G22 8, G23 83,325,000, G24 1,005,000, G25 1.
  - Implement: `src/engine/loans/scheduledPayment.ts`. Branch on a = 0 before building the annuity denominator. No `Math.pow` or `**` on numbers.
  - Done when: tests pass.

- [x] **T10** [AC-7, AC-9, EC-4, EC-5, EC-7] Add `minimumPayment`
  - Done: `src/engine/loans/minimumPayment.ts`, `src/engine/loans/minimumPayment.test.ts`
  - Test first: `src/engine/loans/minimumPayment.test.ts`:
    - property: interest ≤ result ≤ B + interest. Result ≥ 2,500 unless B + interest < 2,500, in which case it equals B + interest;
    - golden: G10 row 0 (B 500,000, interest 10,000 → 15,000), G10 row 1 (495,000, 9,900 → 14,850), G13 (2,000, 40 → 2,040), G14 (150, 2 → 152), G17 row 0 (100,000, 0 → 2,500).
  - Implement: `src/engine/loans/minimumPayment.ts`
  - Done when: tests pass.

- [x] **T11** [AC-11, EC-13, EC-15] Add `extraPaymentsDue`
  - Done: `src/engine/loans/extraPayments.ts`, `src/engine/loans/extraPayments.test.ts`
  - Test first: `src/engine/loans/extraPayments.test.ts`:
    - property: equals a hand-filtered sum over random ExtraPayments, and is 0 when no range covers the Period;
    - golden: G9's ExtraPayment gives 0 at Period 11, 20,000 at 12 and 23, and 0 at 24. G8's gives 1,000,000 at 12 and 0 at 11 and 13. G9 + G8 together give 1,020,000 at 12. `untilPeriod` = `fromPeriod` applies once.
  - Implement: `src/engine/loans/extraPayments.ts`
  - Done when: tests pass.

- [x] **T12** [AC-1, AC-2, AC-3, AC-4, AC-13, AC-14, EC-1, EC-2, EC-3, EC-10, EC-11, EC-14, EC-17, EC-18] `simulateDebt` for amortized `term` loans
  - Done: `src/engine/loans/simulateDebt.ts`, `src/engine/loans/simulateDebt.test.ts`
  - Test first: `src/engine/loans/simulateDebt.test.ts`:
    - golden: G1 (all AC-1 rows and totals), G2, G3, G4 and G5 (0% APR, EC-1), G20 (Horizon 120, null), G22, G23, G24, G25 (early payoff, 301 rows);
    - an amortized balance of 0 gives `rows: []` and `periodsToPayoff` 0 (EC-2);
    - property: for random term loans (a weighted toward 0), the row invariants of AC-14 hold, and with Horizon ≥ n, `periodsToPayoff` ≤ n and is never null.
  - Implement: `src/engine/loans/simulateDebt.ts` (the per-Period loop for `term`; other forms throw "not implemented" until T13 and T14, and no test reaches them)
  - Done when: tests pass.

- [x] **T13** [AC-5, AC-6, AC-13, AC-14, EC-8, EC-9] `simulateDebt` for amortized `payment` loans
  - Done: `src/engine/loans/simulateDebt.ts`, `src/engine/loans/simulateDebt.test.ts`
  - Test first: `src/engine/loans/simulateDebt.test.ts`:
    - golden: G6 (221 Periods, final payment 40,763) and G21 (null after 600, last end 19,996,512);
    - property, EC-9: for random (B, a, m), `AmortizedDebtSchema` accepts iff m > `periodInterest(B, a)`. Every accepted loan has endBalance ≤ startBalance in every row.
  - Implement: `src/engine/loans/simulateDebt.ts`
  - Done when: tests pass.

- [x] **T14** [AC-7, AC-8, AC-9, AC-13, AC-14, EC-2, EC-4, EC-5, EC-6, EC-7] `simulateDebt` for revolving Debts
  - Done: `src/engine/loans/simulateDebt.ts`, `src/engine/loans/simulateDebt.test.ts`
  - Test first: `src/engine/loans/simulateDebt.test.ts`:
    - golden: G10, G11, G12 (fixed below minimum, EC-6), G13, G14, G15 (Horizon 12, null), G17 and G19 (zero balance);
    - property: every row's regular payment ≥ `minimumPayment(startBalance, interest)` (or equals startBalance + interest), and the AC-14 invariants hold.
  - Implement: `src/engine/loans/simulateDebt.ts`
  - Done when: tests pass, and the "not implemented" branch is gone.

- [x] **T15** [AC-10, AC-11, AC-12, AC-15, EC-12, EC-13] Apply ExtraPayments in `simulateDebt`
  - Done: `src/engine/loans/simulateDebt.ts`, `src/engine/loans/simulateDebt.test.ts`
  - Test first: `src/engine/loans/simulateDebt.test.ts`:
    - golden: G7 (252 Periods, 7,980,086 less interest than G1), G8 (row 12), G9, G16 (final row extra capped at 5,055), G18 (lump sum capped at 2,463,239);
    - property: adding any ExtraPayment to any input never increases `totalInterest` and never increases `periodsToPayoff` (null counts as worst). ExtraPayments only at Periods ≥ the schedule's row count leave it deep-equal (EC-13). The `term` loan's scheduled payment is unchanged by ExtraPayments.
  - Implement: `src/engine/loans/simulateDebt.ts`
  - Done when: tests pass.

- [x] **T16** [AC-14, AC-15, AC-16, EC-11] Cross-cutting invariants, determinism and boundary
  - Done: `src/engine/loans/simulateDebt.test.ts` (no production change needed; these verification tests passed immediately, as expected)
  - Test first: `src/engine/loans/simulateDebt.test.ts`:
    - property over arbitrary `DebtSimulationInput` (both forms, 0–3 ExtraPayments, balance up to 1,000,000,000, any Horizon): every AC-14 row invariant; AC-15 totals (balance + totalInterest = totalPaid + last endBalance; payoff ⇒ rows = `periodsToPayoff` and last end 0); every output is safe integers and parses with `DebtScheduleSchema`; two calls on a deep-frozen input are deep-equal (no mutation);
    - golden: a table-driven sweep over all G1–G25 summaries.
  - Implement: refactor `src/engine/loans/` only if needed. Run `pnpm lint` to confirm the ADR 0014 boundary.
  - Done when: tests pass, `pnpm check` is green, and `src/engine/loans/` imports only `./`, `@/engine/money` and `@/schemas/debt` types.
