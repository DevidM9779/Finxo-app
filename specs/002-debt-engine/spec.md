# 002. Debt engine: revolving and amortized Debts with ExtraPayments

- Status: Approved
- Date: 2026-12-19
- Product area: Debts · MVP
- OnboardingPath: both

## What

A pure engine module, `src/engine/loans/`, that turns one **Debt** into a **DebtSchedule**: month-by-month interest, principal (scheduled and extra), payment and remaining balance, plus total interest, total paid and the number of Periods until payoff, all in Cents.

- **Revolving** Debt (credit card): interest compounds monthly on the unpaid balance. It is paid either the **MinimumPayment** (interest + 1% of the balance, at least $25), recalculated every Period, or a fixed monthly amount that never drops below that Period's MinimumPayment.
- **Amortized** Debt (`LoanType` `mortgage`, `auto` or `student`): it is described by its remaining term (the engine derives the scheduled payment with the annuity formula) or by its monthly payment from a statement (the engine derives the payoff).
- **ExtraPayment** Changes (recurring from a Period, or a one-time lump sum) go straight to principal on either form of Debt. The regular payment stays the same, so the payoff comes sooner.

This spec covers the engine and its Zod schemas only. It adds no UI, no Sankey wiring, no FinancialProfile fields, no persistence and no workers.

## Why

- product.md §5 Debts (MVP) asks for two Insights. The first is "total interest and time to payoff at the minimum payment versus higher payments" for credit cards. The second is "principal vs interest in every payment from day 1 to payoff, updating live as the payment amount changes" for loans. Both need a correct month-by-month DebtSchedule first.
- The core lesson is that a card balance is a _negative investment_ compounding against you, and that early mortgage payments are mostly interest (§1 vision point 4). That has to be shown with real numbers, not told (principle 1, _Show, don't lecture_), e.g. "At the minimum payment, you'd pay an estimated $8,886.94 in interest" (G10).
- Wrong numbers teach wrong lessons (ADR 0005). Every figure must match published loan-payment benchmarks and an independent exact-arithmetic reference, to the cent.
- The Baseline vs Scenario Comparison ("debt-free 6 years sooner", "interest saved") is built from DebtSchedules with and without ExtraPayments (journeys 3–5).

## Glossary

- Uses: Cents, Basis points (bps), Period, Horizon, Nominal, Today's dollars, Node (`debt`), Flow, Debt (`revolving`, `amortized`), Change, Baseline, Scenario, Projection, Comparison, Insight, Tip, GlossaryTerm, Assumptions.
- New terms (added to product.md by Task 1):
  - **LoanType**: the kind of an `amortized` Debt: `mortgage`, `auto` or `student`. In v1 it is a label: the math is the same for all three.
  - **MinimumPayment**: the smallest monthly payment a `revolving` Debt allows: that Period's interest plus 1% of the balance, at least $25, or the whole balance plus interest if that is less.
  - **ExtraPayment**: a Change that adds money to a Debt's principal on top of its regular payment, either `recurring` (an amount every month from one Period, optionally until another) or a one-time `lump-sum`. The regular payment stays the same, so the Debt is paid off sooner.
  - **DebtSchedule**: the month-by-month result of paying one Debt: for each Period the interest, the principal paid (scheduled and extra), the payment and the remaining balance, plus total interest, total paid and the number of Periods to payoff.

## Scope

### In scope

- `src/schemas/period.ts`: `PeriodSchema` (integer 0–599) and `HorizonSchema` (integer 1–600).
- `src/schemas/money.ts`: add `PositiveCentsSchema` (Cents > 0).
- `src/schemas/debt.ts`: `AprBpsSchema` (0–9,999 bps), `LoanTypeSchema`, `RevolvingPaymentPlanSchema`, `AmortizedPaymentTermsSchema`, `RevolvingDebtSchema`, `AmortizedDebtSchema`, `DebtSchema`, `ExtraPaymentSchema`, `DebtSimulationInputSchema`, `DebtScheduleRowSchema` and `DebtScheduleSchema`. Types come from `z.infer`.
- `src/engine/loans/`: per-Period interest, the derived scheduled payment (exact, including 0% APR), the MinimumPayment, the ExtraPayment total for a Period, and `simulateDebt()` producing a DebtSchedule.
- Golden fixture `src/engine/__fixtures__/debts.ts`. Property tests with fast-check.
- Docs: the 4 Glossary terms in product.md, and draft ADR 0018 (Proposed).

### Out of scope

- Any UI, Insight charts, Sankey Nodes or Flows, Tips copy, FinancialProfile changes, Dexie changes or migrations, and workers.
- A general `Change` union and Scenario wiring. The scenario spec wraps ExtraPayment into `Change` later.
- Converting to Today's dollars. DebtSchedules are Nominal (ADR 0011), and the display layer deflates them.
- Card realism beyond the MinimumPayment rule: new purchases, fees, penalty and promotional APRs, daily interest, grace periods, cash advances, and user-configurable minimum rules.
- Loan realism: escrow (property tax, insurance), PMI, adjustable rates, recasting, refinancing. For student loans: income-driven plans, deferment, forbearance, subsidies and interest capitalization.
- Negative amortization for amortized Debts (rejected by the schema).
- Paying several Debts together (avalanche or snowball ordering), linking a Debt to an Asset for Equity, and calendar dates (Periods are indexes from the start month).

## Acceptance criteria

All amounts are Cents. Rates are bps. Periods are 0-based indexes. "Paid off at Period k" means the final payment is in row k, and `periodsToPayoff` = k + 1. Golden IDs (G1–G25) refer to cases in `src/engine/__fixtures__/debts.ts`. Every row's interest = `roundCents(startBalance × aprBps / 120,000)`, computed exactly.

**Amortized Debts**

- **AC-1** (G1): Given `{ form: 'amortized', loanType: 'mortgage', balance: 20,000,000, aprBps: 600, paymentTerms: { kind: 'term', remainingTermMonths: 360 } }`, no ExtraPayments and Horizon 600, when `simulateDebt` runs:
  - the scheduled payment is 119,910 (the published $1,199.10);
  - row 0 is `{ startBalance: 20,000,000, interest: 100,000, scheduledPrincipal: 19,910, extraPrincipal: 0, payment: 119,910, endBalance: 19,980,090, cumulativeInterest: 100,000 }`;
  - row 359 is `{ startBalance: 119,417, interest: 597, scheduledPrincipal: 119,417, payment: 120,014, endBalance: 0 }`;
  - `totalInterest` = 23,167,704, `totalPaid` = 43,167,704 and `periodsToPayoff` = 360.
- **AC-2**: Given a `term` loan with aprBps a > 0, balance B and term n, then `scheduledPayment(B, a, n)` = `roundCents` of the exact rational B·a·(120,000 + a)ⁿ / (120,000·((120,000 + a)ⁿ − 120,000ⁿ)), rounded half away from zero (ADR 0015). It is computed without floating-point powers.
  - Published benchmarks: (20,000,000, 600, 360) → 119,910; (10,000,000, 600, 360) → 59,955; (30,000,000, 700, 360) → 199,591; (2,500,000, 500, 60) → 47,178.
  - Golden schedules: G2 (auto 2,500,000 at 500 bps over 60 months: payment 47,178, final payment 47,186, `totalInterest` 330,688) and G3 (student 3,000,000 at 550 bps over 120 months: payment 32,558, final payment 32,534, `totalInterest` 906,936).
- **AC-3** (G1, G2, G4, G5, G25): Given a `term` loan with no ExtraPayments and Horizon ≥ n:
  - every row before the last pays the scheduled payment;
  - if the loan is still unpaid at row n−1, that row pays exactly its startBalance + interest, whether that is more or less than the scheduled payment;
  - `periodsToPayoff` ≤ n, and it equals n for G1–G5 and G22–G24;
  - it can be less than n when rounding (of the scheduled payment, or of a Period's interest) pays the balance down faster than the exact annuity; the last row then pays at most the scheduled payment (EC-18). At 0% APR, a payment that was not rounded up pays off in exactly n.
- **AC-4** (G4, G5): Given a `term` loan with `aprBps` 0, then the scheduled payment = `roundCents(B / n)` with no annuity formula (no division by zero), every interest is 0, and `totalPaid` = B.
  - G4 (1,000,000 over 36 months): payment 27,778, final payment 27,770.
  - G5 (1,000,000 over 7 months): payment 142,857, final payment 142,858.
- **AC-5** (G6): Given `paymentTerms: { kind: 'payment', monthlyPayment: m }`, then every row pays m until a Period where startBalance + interest ≤ m. That row pays startBalance + interest. For G6 (mortgage 20,000,000 at 600 bps, m = 150,000): `periodsToPayoff` 221, final payment 40,763, `totalInterest` 13,040,763, `totalPaid` 33,040,763.
- **AC-6**: `AmortizedDebtSchema` accepts a `payment` loan only when `monthlyPayment` > the first Period's interest (`roundCents(balance × aprBps / 120,000)`). For balance 20,000,000 at 600 bps, 100,000 is rejected with the message "This payment doesn't cover the monthly interest." and 100,001 is accepted (G21).

**Revolving Debts**

- **AC-7** (G10): Given `{ form: 'revolving', balance: 500,000, aprBps: 2,400, paymentPlan: { kind: 'minimum' } }` and Horizon 600, then each row's payment = MinimumPayment = min(startBalance + interest, max(2,500, interest + `roundCents(startBalance / 100)`)).
  - Row 0: interest 10,000, payment 15,000, scheduledPrincipal 5,000, endBalance 495,000.
  - Row 1: interest 9,900, payment 14,850.
  - Paid off at Period 233 with final payment 1,893. `totalInterest` 888,694, `totalPaid` 1,388,694, `periodsToPayoff` 234.
- **AC-8** (G11, G12): Given `paymentPlan: { kind: 'fixed', monthlyPayment: f }`, then each row's regular payment = min(startBalance + interest, max(f, MinimumPayment)).
  - G11 (f = 30,000): `periodsToPayoff` 21, `totalInterest` 114,333.
  - G12 (f = 10,000, below the first MinimumPayment of 15,000): row 0 pays 15,000. Later rows pay 10,000 once the MinimumPayment falls below it. `periodsToPayoff` 96, `totalInterest` 554,763.
- **AC-9** (G13, G17): The MinimumPayment's $25 floor and payoff cap hold:
  - G13 (balance 2,000 at 2,400 bps): one row, interest 40, payment 2,040.
  - G17 (balance 100,000 at 0 bps): 40 rows of 2,500, `totalInterest` 0.

**ExtraPayments**

- **AC-10** (G7): Given G1 plus `{ kind: 'recurring', amount: 20,000, fromPeriod: 0 }`, then every row's `extraPrincipal` is 20,000 until the final row, and the scheduled payment stays 119,910.
  - Row 0: payment 139,910, endBalance 19,960,090.
  - `periodsToPayoff` 252 (108 Periods sooner than G1), `totalInterest` 15,187,618 (7,980,086 less than G1).
- **AC-11** (G8, G9): A `lump-sum` adds its amount only in its `atPeriod`. A `recurring` with `untilPeriod` applies to Periods `fromPeriod`…`untilPeriod` inclusive. ExtraPayments active in the same Period add up.
  - G8 (G1 + lump-sum 1,000,000 at Period 12): `periodsToPayoff` 318, `totalInterest` 19,086,138.
  - G9 (G1 + recurring 20,000 for Periods 12–23): `periodsToPayoff` 350, `totalInterest` 22,121,289.
- **AC-12** (G16, G18): Within a Period, `extraPrincipal` = min(sum of active ExtraPayments, startBalance + interest − regular payment). Any excess is dropped and appears nowhere.
  - G16 (G10 + recurring 10,000): final row `scheduledPrincipal` 2,352, `extraPrincipal` 5,055; `periodsToPayoff` 40, `totalInterest` 192,768.
  - G18 (G2 + lump-sum 5,000,000 at Period 0): one row with `extraPrincipal` 2,463,239 and payment 2,510,417.

**Horizon and invariants**

- **AC-13** (G15, G20, G21): The schedule stops at payoff or after `horizonPeriods` rows, whichever comes first. If the balance is not 0 after the last row, `periodsToPayoff` is `null`.
  - G15 (G10 with Horizon 12): 12 rows, `totalInterest` 113,615, `totalPaid` 170,423, last endBalance 443,192.
  - G20 (G1 with Horizon 120): last endBalance 16,737,160.
  - G21 (payment 100,001, Horizon 600): last endBalance 19,996,512.
- **AC-14**: For every valid input and every row:
  - payment = interest + scheduledPrincipal + extraPrincipal;
  - endBalance = startBalance + interest − payment;
  - endBalance ≥ 0; scheduledPrincipal ≥ 0; extraPrincipal ≥ 0;
  - each row's startBalance equals the previous row's endBalance (row 0: the Debt's balance);
  - cumulativeInterest is the running sum of interest; endBalance ≤ startBalance.
- **AC-15**: For every valid input: `totalInterest` = Σ interest, `totalPaid` = Σ payment, and balance + `totalInterest` = `totalPaid` + last endBalance (exact Cents). When `periodsToPayoff` ≠ null, it equals the number of rows and the last endBalance is 0. Adding an ExtraPayment never increases `totalInterest` and never delays payoff.
- **AC-16**: Given the same input twice, `simulateDebt` returns deep-equal results and does not mutate its arguments. `src/engine/loans/` passes the engine ESLint boundary (no clock, randomness or non-engine imports), and every result parses with `DebtScheduleSchema`.

**Schemas and docs**

- **AC-17**: The schemas accept exactly the following:
  - `aprBps` an integer 0–9,999;
  - `balance` a non-negative Cents;
  - `remainingTermMonths` an integer 1–600;
  - `monthlyPayment` and ExtraPayment `amount` Cents > 0;
  - `fromPeriod`, `untilPeriod` and `atPeriod` integers 0–599, with `untilPeriod` ≥ `fromPeriod`;
  - `horizonPeriods` an integer 1–600;
  - `form`, `loanType`, `paymentPlan.kind`, `paymentTerms.kind` and ExtraPayment `kind` only from their enums.
    A missing `extraPayments` parses as `[]`.
- **AC-18**: product.md's Glossary contains LoanType, MinimumPayment, ExtraPayment and DebtSchedule exactly as defined above, and `docs/decisions/0018-debt-simulation-model.md` exists with `Status: Proposed`.

## Edge cases

- **EC-1** (G4, G5, the 0% APR `term` loan): `aprBps` 0 with `paymentTerms.kind: 'term'`. The annuity formula's denominator (120,000 + a)ⁿ − 120,000ⁿ is 0, so `scheduledPayment` must branch on a = 0 before evaluating it and return `roundCents(B / n)`. Rounding up (G4) makes the final payment smaller. Rounding down (G5) makes it larger. The property test covers `aprBps` 0 for every n in 1–600 and finite results with no thrown error.
- **EC-2** (G19): balance 0 (either form) → `rows: []`, `totalInterest` 0, `totalPaid` 0, `periodsToPayoff` 0. ExtraPayments are ignored.
- **EC-3** (G24): `remainingTermMonths` 1 → a single row paying balance + interest (1,000,000 at 600 bps → payment 1,005,000).
- **EC-4** (G14): an exact half-cent tie: balance 150 at 1,200 bps → interest exactly 1.5 → 2. The 1% part is also 1.5 → 2. The MinimumPayment is capped at 152 = balance + interest.
- **EC-5** (G13): balance + interest below 2,500 → the MinimumPayment is balance + interest, and the Debt is paid off in one row.
- **EC-6** (G12): a fixed card payment below that Period's MinimumPayment → the MinimumPayment is paid instead. It is never a shortfall.
- **EC-7** (G17): a revolving Debt at 0 bps → MinimumPayment = max(2,500, 1% of balance), interest 0 every Period.
- **EC-8** (G21): an amortized `payment` loan just above the first Period's interest (100,001 vs 100,000) → accepted. It is not paid off within the Horizon (`periodsToPayoff` null), and the balance never grows.
- **EC-9**: an amortized `payment` loan with payment ≤ first-Period interest → rejected by the schema (AC-6). The check uses exact integer arithmetic, and a property test confirms it agrees with the engine's rounded interest.
- **EC-10** (G22): a `term` loan whose derived payment rounds to exactly the interest (balance 100 at 9,999 bps over 600 months → payment 8 = interest 8). `scheduledPrincipal` is 0 for rows 0–598, and row 599 pays 108. Still paid off at Period 599 (AC-3).
- **EC-11** (G23): huge values: balance 1,000,000,000 (= $10M) at 9,999 bps over 600 months computes without error (payment 83,325,000, `totalInterest` 49,995,000,000). Every output is a safe integer. If any intermediate would leave the safe-integer range, the engine throws a `RangeError` (money.ts behavior) and never loses precision silently.
- **EC-12** (G18): an ExtraPayment larger than what is owed → capped at startBalance + interest − regular payment. The Debt is paid off in that row, and the excess is dropped.
- **EC-13**: ExtraPayments whose Periods are all after payoff, or at or after the Horizon → the schedule is identical to the one without them.
- **EC-14** (G20): a `term` loan with n > `horizonPeriods` → `horizonPeriods` rows with no final-payment absorption, and `periodsToPayoff` null.
- **EC-15**: a `recurring` ExtraPayment with `untilPeriod` < `fromPeriod` → rejected. With `untilPeriod` = `fromPeriod` → applies in exactly one Period.
- **EC-16**: negative, fractional or non-numeric amounts, rates or Periods; `aprBps` 10,000; `remainingTermMonths` 0 or 601; `horizonPeriods` 0 or 601; `monthlyPayment` or ExtraPayment `amount` 0 → rejected.
- **EC-17**: the scheduled payment rounds up (G4: 27,777.78 → 27,778) → the final row still pays only startBalance + interest. Overpaid cents never make endBalance negative.
- **EC-18** (G25, a 0% APR `term` loan paid off early): balance 301 at 0 bps over 600 months → payment `roundCents(301 / 600)` = 1 (0.5017 rounds up). The balance reaches 0 at Period 300, so there are 301 rows, `periodsToPayoff` 301 (< n) and `totalPaid` 301. There is no row with a zero balance and no negative balance.

## Copy and education constraints

This spec ships no UI copy. These are constraints for the later UI spec that consumes this engine:

- Every interest total and payoff figure is labeled an **estimate**: "an estimated $8,886.94 in interest", "paid off in about 19 years 6 months". Never "you will pay" or "guaranteed".
- Assumptions shown next to a card DebtSchedule:
  - the APR is fixed;
  - interest is compounded monthly (card statements use daily interest, so real totals differ slightly; ADR 0004);
  - no new purchases or fees;
  - the MinimumPayment rule "interest + 1% of balance, at least $25" (issuers' rules vary).
- Assumptions shown next to a loan DebtSchedule: a fixed rate, and principal and interest only (no escrow, insurance or PMI). For student loans, standard repayment (no income-driven plan).
- DebtSchedules are deterministic (no Band, ADR 0011). Payments are fixed in Nominal dollars. If a Projection shows them in Today's dollars, say so.
- Candidate Tips:
  - "At this APR, an unpaid balance grows like an investment working against you."
  - "In the first years of a mortgage, most of each payment is interest."
  - "Extra payments go straight to principal, so less interest builds up afterwards."
    These are arithmetic consequences, not instructions (ADR 0009).
- Candidate GlossaryTerms: APR, minimum payment, principal, interest, amortization, compound interest, payoff.
- Code comments and test names use the Glossary terms exactly: Debt, DebtSchedule, MinimumPayment, ExtraPayment, LoanType, Period, Horizon.

## Decisions log

- Q: How is an amortized loan described? → A: Balance + APR + either remaining term (payment derived) or monthly payment (payoff derived). (user)
- Q: Which MinimumPayment rule? → A: Fixed rule: interest + 1% of balance, $25 floor. Not configurable. (user)
- Q: Which balance does the 1% apply to? → A: The start-of-Period balance, before that Period's interest. (user)
- Q: How is a revolving Debt paid in the Baseline? → A: `minimum` (recalculated each Period) or `fixed`. A fixed amount below the MinimumPayment pays the MinimumPayment. (user)
- Q: Which ExtraPayment Changes? → A: `recurring` (from a Period, optional inclusive end) and `lump-sum`, for both forms. They go to principal with no recast. (user)
- Q: Rounding? → A: One `roundCents()` per money amount per Period, from exact values: interest, and the MinimumPayment's 1% part. The scheduled payment is rounded once at derivation. The final payment absorbs leftover cents. Recorded in ADR 0018. (user)
- Q: Where do the schemas go? → A: Standalone `src/schemas/debt.ts`. FinancialProfile, Dexie and migrations are unchanged. The general `Change` union is deferred to the scenario spec. (user)
- Q: Golden reference? → A: Published payment benchmarks plus full schedules from an independent exact-rational script (Python `fractions`), documented in the fixture header. (user)
- Q: DebtSchedule shape? → A: Rows with period, startBalance, interest, scheduledPrincipal, extraPrincipal, payment, endBalance, cumulativeInterest. Summary: totalInterest, totalPaid, periodsToPayoff. (user)
- Q: Input limits? → A: APR 0–9,999 bps; term 1–600; payment and ExtraPayment > 0; Horizon 1–600; safe-integer overflow throws `RangeError`; tests up to $10M. (user)
- Q: Amortized payment ≤ interest? → A: Rejected by the schema with a plain error. (user)
- Q: Glossary? → A: DebtSchedule, MinimumPayment, ExtraPayment, plus LoanType under Debt. (user)
- Proposed by Claude and confirmed by the user in the scope summary:
  - the scheduled payment is derived with exact BigInt arithmetic;
  - an overpayment beyond what is owed is dropped;
  - `periodsToPayoff` is 0 for a zero balance and null past the Horizon (instead of a separate "periods simulated" field);
  - ADR 0018 is drafted as Proposed;
  - the out-of-scope list above;
  - DebtSchedules are Nominal with no Band (derived from ADR 0011). (user)
- Q: 0% APR on a `term` loan? → A: Covered explicitly as EC-1 with goldens G4 and G5: payment = `roundCents(B / n)`, with no annuity division. (user) While computing goldens, Claude found that a tiny 0% loan whose payment rounds up pays off before n Periods. AC-3 now says `periodsToPayoff` ≤ n, and the case is added as EC-18 / G25. This follows from the agreed rules, so no rule changed.
- Q: Is a `term` loan paid off before n only when its payment was rounded up? → A: No. Found during /factory-review (B1): Period interest rounding can also clear the balance early (e.g. 2,129 Cents at 31 bps over 180 months: payment 12, rounded down from 12.106, paid off in 179 Periods). AC-3 now says early payoff can come from rounding of the scheduled payment or of a Period's interest, the last row then pays at most the scheduled payment, and only at 0% APR does a payment that was not rounded up pay off in exactly n. The engine and the agreed rules are unchanged. (user)
