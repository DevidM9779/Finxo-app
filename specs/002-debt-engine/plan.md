# 002. Plan

## Approach

Build bottom-up, test-first, inside `src/engine/loans/`:

1. Docs: 4 Glossary terms and draft ADR 0018.
2. Schemas: Period/Horizon, `PositiveCentsSchema`, then the Debt inputs, ExtraPayment, simulation input and DebtSchedule output.
3. The golden fixture (⚠ approval), produced by the independent reference script in the Appendix.
4. Small pure helpers, each with property and golden tests: `ratioForRounding`, `periodInterest`, `scheduledPayment`, `minimumPayment`, `extraPaymentsDue`.
5. `simulateDebt`, in three slices (amortized, revolving, ExtraPayments), then the cross-cutting invariants.

**Per-Period algorithm** (Period p, starting balance B, until B = 0 or p = `horizonPeriods`):

```
interest  = periodInterest(B, aprBps)                       // roundCents, once
owed      = B + interest                                    // exact
regular   = amortized term:    p == n-1 ? owed : scheduled  // scheduled derived once, before the loop
            amortized payment: monthlyPayment
            revolving minimum: minimumPayment(B, interest)
            revolving fixed:   max(monthlyPayment, minimumPayment(B, interest))
regular   = min(regular, owed)
extra     = min(extraPaymentsDue(p, extraPayments), owed - regular)
payment   = regular + extra
row       = { period: p, startBalance: B, interest, scheduledPrincipal: regular - interest,
              extraPrincipal: extra, payment, endBalance: owed - payment, cumulativeInterest }
B         = owed - payment
```

`minimumPayment(B, interest)` = min(B + interest, max(2,500, interest + roundCents(B / 100))).

**Precision strategy.** Every rounded amount comes from an exact rational. The numerator and denominator are built as **BigInt**, then a helper `ratioForRounding(numerator, denominator)` returns a plain number that sits in the same half-unit bucket as the exact quotient q + r/d:

- q + 0.25 when 2r < d;
- q + 0.5 when 2r = d (a true tie);
- q + 0.75 when 2r > d.

`roundCents()` then does the one and only rounding (half away from zero, ADR 0015). The helper never rounds on its own: it hands `roundCents` a number that `roundCents` rounds to the same result as the exact value. This is why no floating-point `Math.pow`, which ECMAScript lets each engine approximate differently, touches money. The helper throws a `RangeError` if q > 2⁵¹ − 1, where quarter offsets stop being exactly representable (about $22 trillion). All other money arithmetic uses `addCents` and `subtractCents`, which throw on unsafe results (EC-11).

The three rounded amounts per Debt:

| Amount                          | Exact rational                                             | When                                                                                              |
| ------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Interest                        | B · a / 120,000                                            | Every Period                                                                                      |
| MinimumPayment's 1% part        | B / 100                                                    | Every Period, revolving only                                                                      |
| Scheduled payment (a > 0)       | B·a·(120,000 + a)ⁿ / (120,000·((120,000 + a)ⁿ − 120,000ⁿ)) | Once, before the loop                                                                             |
| Scheduled payment (a = 0, EC-1) | B / n                                                      | Once, before the loop. Branch **before** building the annuity denominator, which is 0 when a = 0. |

At most (120,000 + 9,999)⁶⁰⁰ has about 3,070 digits. That is one BigInt power per `term` loan, which costs microseconds.

**Inputs are trusted inside the engine.** `DebtSimulationInput` is parsed at the boundary (ADR 0007). The engine does not re-validate.

## Schemas (src/schemas)

`src/schemas/money.ts` (modify): add `PositiveCentsSchema = CentsSchema.refine((amount) => amount > 0, { error: 'Amount must be more than zero.' })`.

`src/schemas/period.ts` (new):

- `PeriodSchema = z.int().min(0).max(599)`: a Period index from the start month (Horizon cap 50 years = 600 Periods).
- `HorizonSchema = z.int().min(1).max(600)`: a number of Periods.

`src/schemas/debt.ts` (new). It imports `zod`, `@/schemas/money`, `@/schemas/rates` and `@/schemas/period` only:

- `AprBpsSchema = BasisPointsSchema.max(9999, { error: 'APR must be less than 100% (9,999 bps or less).' })`
- `LoanTypeSchema = z.enum(['mortgage', 'auto', 'student'])`
- `RevolvingPaymentPlanSchema = z.discriminatedUnion('kind', [z.object({ kind: z.literal('minimum') }), z.object({ kind: z.literal('fixed'), monthlyPayment: PositiveCentsSchema })])`
- `AmortizedPaymentTermsSchema = z.discriminatedUnion('kind', [z.object({ kind: z.literal('term'), remainingTermMonths: z.int().min(1).max(600) }), z.object({ kind: z.literal('payment'), monthlyPayment: PositiveCentsSchema })])`
- `RevolvingDebtSchema = z.object({ form: z.literal('revolving'), balance: NonNegativeCentsSchema, aprBps: AprBpsSchema, paymentPlan: RevolvingPaymentPlanSchema })`
- `AmortizedDebtSchema = z.object({ form: z.literal('amortized'), loanType: LoanTypeSchema, balance: NonNegativeCentsSchema, aprBps: AprBpsSchema, paymentTerms: AmortizedPaymentTermsSchema })`.
  - It is `.refine`d for `paymentTerms.kind === 'payment'`: accepted only when `monthlyPayment` > `roundCents(balance × aprBps / 120,000)`.
  - The check is exact integer math in BigInt, with no engine import: `2n·B·a < 120_000n·(2n·m − 1n)`. That works because, for x ≥ 0 and integer m, m > round-half-away(x) ⇔ x < m − ½.
  - Error copy: "This payment doesn't cover the monthly interest." on path `['paymentTerms', 'monthlyPayment']` (AC-6, EC-9).
- `DebtSchema = z.discriminatedUnion('form', [RevolvingDebtSchema, AmortizedDebtSchema])`
- `ExtraPaymentSchema = z.discriminatedUnion('kind', [...])` with two members:
  - `z.object({ kind: z.literal('recurring'), amount: PositiveCentsSchema, fromPeriod: PeriodSchema, untilPeriod: PeriodSchema.optional() })`, refined so that `untilPeriod === undefined || untilPeriod >= fromPeriod` (EC-15);
  - `z.object({ kind: z.literal('lump-sum'), amount: PositiveCentsSchema, atPeriod: PeriodSchema })`.
  - Zod 4.6 keeps a refined object a `ZodObject`, so it is a valid union member.
- `DebtSimulationInputSchema = z.object({ debt: DebtSchema, extraPayments: z.array(ExtraPaymentSchema).default([]), horizonPeriods: HorizonSchema })`
- `DebtScheduleRowSchema = z.object({ period: PeriodSchema, startBalance: NonNegativeCentsSchema, interest: NonNegativeCentsSchema, scheduledPrincipal: NonNegativeCentsSchema, extraPrincipal: NonNegativeCentsSchema, payment: NonNegativeCentsSchema, endBalance: NonNegativeCentsSchema, cumulativeInterest: NonNegativeCentsSchema })`
- `DebtScheduleSchema = z.object({ rows: z.array(DebtScheduleRowSchema).max(600), totalInterest: NonNegativeCentsSchema, totalPaid: NonNegativeCentsSchema, periodsToPayoff: z.int().min(0).max(600).nullable() })`
- Types (`z.infer`): `LoanType`, `RevolvingPaymentPlan`, `AmortizedPaymentTerms`, `RevolvingDebt`, `AmortizedDebt`, `Debt`, `ExtraPayment`, `DebtSimulationInput` (output type, `extraPayments` defaulted), `DebtScheduleRow`, `DebtSchedule`.

The FinancialProfile is **unchanged**.

## Engine (src/engine)

All files are in `src/engine/loans/`. Imports are limited to `./sibling`, `@/engine/money` and `type` imports from `@/schemas/debt` (ADR 0014). There is no import from `engine/tax/`: BigInt replaces `mulExact` here (see Risks).

| File                  | Export                                                                                                                                                                         | Units                            | Rounding                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- | ------------------------------------------------------- |
| `ratioForRounding.ts` | `ratioForRounding(numerator: bigint, denominator: bigint): number`. Needs numerator ≥ 0 and denominator > 0, else `RangeError`. Throws `RangeError` if the quotient > 2⁵¹ − 1. | Exact rational → bucketed number | None (it feeds `roundCents`)                            |
| `interest.ts`         | `periodInterest(balance: Cents, aprBps: number): Cents`                                                                                                                        | Cents, bps                       | `roundCents(ratioForRounding(B·a, 120_000n))`           |
| `scheduledPayment.ts` | `scheduledPayment(balance: Cents, aprBps: number, termMonths: number): Cents`. For a = 0: `B / n` (EC-1). For a > 0: the annuity rational.                                     | Cents, bps, Periods              | One `roundCents`, at derivation                         |
| `minimumPayment.ts`   | `MINIMUM_PAYMENT_FLOOR = cents(2_500)`, `minimumPayment(startBalance: Cents, interest: Cents): Cents`                                                                          | Cents                            | `roundCents(ratioForRounding(B, 100n))` for the 1% part |
| `extraPayments.ts`    | `extraPaymentsDue(period: number, extraPayments: readonly ExtraPayment[]): Cents`: the sum of active `recurring` (inclusive range) and `lump-sum` amounts                      | Cents, Period                    | None (integer sum via `addCents`)                       |
| `simulateDebt.ts`     | `simulateDebt(input: DebtSimulationInput): DebtSchedule`: the per-Period algorithm above. Builds new arrays, never mutates `input`.                                            | Cents, Periods                   | Only through the helpers above                          |

The engine adds no Band and no inflation. DebtSchedules are Nominal (ADR 0011).

## Persistence (src/db)

Unchanged. No migration.

## Workers

Not needed. One DebtSchedule is at most 600 rows of integer math, with one BigInt power, so it runs fast enough on the main thread, including during live drags. The scenario spec may batch Debts into the Band worker later.

## UI (src/features, src/ui)

None in this spec. The Debts Insights (minimum vs higher payment, principal vs interest per payment) are a later spec that consumes `simulateDebt` and `scheduledPayment`.

## Files to touch

| Path                                               | New/Modify | Why                                          | Protected?                           |
| -------------------------------------------------- | ---------- | -------------------------------------------- | ------------------------------------ |
| `docs/product.md`                                  | Modify     | 4 Glossary terms (AC-18)                     | No                                   |
| `docs/decisions/0018-debt-simulation-model.md`     | New        | Draft ADR, `Status: Proposed` (AC-18)        | New Proposed ADRs allowed (ADR 0016) |
| `src/schemas/money.ts`                             | Modify     | `PositiveCentsSchema`                        | No                                   |
| `src/schemas/money.test.ts`                        | New        | Tests for `PositiveCentsSchema`              | No                                   |
| `src/schemas/period.ts`, `period.test.ts`          | New        | Period and Horizon                           | No                                   |
| `src/schemas/debt.ts`, `debt.test.ts`              | New        | Debt, ExtraPayment, input and output schemas | No                                   |
| `src/engine/__fixtures__/debts.ts`                 | New        | Golden cases G1–G25 and payment benchmarks   | **Yes, ⚠ needs approval**            |
| `src/engine/loans/.gitkeep`                        | Delete     | The folder now has code                      | No                                   |
| `src/engine/loans/ratioForRounding.ts`, `.test.ts` | New        | Exact-rational → roundable number            | No                                   |
| `src/engine/loans/interest.ts`, `.test.ts`         | New        | `periodInterest`                             | No                                   |
| `src/engine/loans/scheduledPayment.ts`, `.test.ts` | New        | Annuity payment and 0% APR                   | No                                   |
| `src/engine/loans/minimumPayment.ts`, `.test.ts`   | New        | MinimumPayment                               | No                                   |
| `src/engine/loans/extraPayments.ts`, `.test.ts`    | New        | ExtraPayment sum per Period                  | No                                   |
| `src/engine/loans/simulateDebt.ts`, `.test.ts`     | New        | DebtSchedule                                 | No                                   |
| `src/engine/loans/fixture.test.ts`                 | New        | The fixture parses and is self-consistent    | No                                   |

## Tests

**Property tests (fast-check).** Arbitraries: balance 0–1,000,000,000; aprBps 0–9,999 (with extra weight on 0 and 9,999); term 1–600; Horizon 1–600; 0–3 ExtraPayments. `payment` loans are built from a payment > `periodInterest`.

- `ratioForRounding`: for random BigInt n ≥ 0 and d > 0, `roundCents(ratioForRounding(n, d))` equals an independent BigInt half-away rounding of n/d.
- `periodInterest`: interest ≥ 0. It is monotone in balance and in APR, and 0 when a = 0 or B = 0.
- `scheduledPayment`:
  - for every a (including 0) and n, a schedule paying it from B is paid off in at most n Periods. If it is paid off before n, its last row pays ≤ the scheduled payment (AC-3, EC-18). At 0% APR, it is paid off in exactly n whenever the payment was rounded down or not rounded;
  - the payment is ≥ `periodInterest(B, a)` and at most B + `periodInterest(B, a)`;
  - for a = 0, n in 1–600: no throw, and n × payment is within n/2 of B (EC-1);
  - the payment is non-increasing in n and non-decreasing in a.
- `minimumPayment`: interest ≤ min ≤ B + interest. min ≥ 2,500 unless B + interest < 2,500.
- `extraPaymentsDue`: equals the hand-summed active amounts. It is 0 outside every range.
- `simulateDebt`:
  - row invariants (AC-14) and total invariants (AC-15);
  - a `term` loan with Horizon ≥ n and no ExtraPayments has `periodsToPayoff` ≤ n, never null (AC-3);
  - an added ExtraPayment never raises `totalInterest` or delays payoff (AC-15);
  - ExtraPayments outside the schedule change nothing (EC-13);
  - determinism and no mutation (AC-16);
  - every result parses with `DebtScheduleSchema`.
- Schema/engine agreement: for random (B, a, m), `AmortizedDebtSchema` accepts the `payment` loan iff m > `periodInterest(B, a)` (EC-9).

**Golden cases** in `src/engine/__fixtures__/debts.ts`. Expected values come from the Appendix reference script, run with Python `fractions.Fraction`; the script is copied into the fixture header. Payment benchmarks are the widely published figures ($1,199.10, $599.55, $1,995.91, $471.78), which the annuity formula reproduces exactly. Public calculators that don't round interest every month report a slightly different total (e.g. $231,676.38 for G1). The fixture header notes this, and our per-Period rounding values are binding.

| ID  | Input (Cents, bps)                                       | Key expected values                                                                                                                                                                                                                                             |
| --- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | mortgage 20,000,000 · 600 · term 360                     | payment 119,910. Row 0 interest 100,000, scheduledPrincipal 19,910, end 19,980,090. Row 1 interest 99,900, scheduledPrincipal 20,010. Row 359 start 119,417, interest 597, payment 120,014. totalInterest 23,167,704. totalPaid 43,167,704. periodsToPayoff 360 |
| G2  | auto 2,500,000 · 500 · term 60                           | payment 47,178. Row 0 interest 10,417, scheduledPrincipal 36,761. Final payment 47,186. totalInterest 330,688. periodsToPayoff 60                                                                                                                               |
| G3  | student 3,000,000 · 550 · term 120                       | payment 32,558. Row 0 interest 13,750. Final payment 32,534. totalInterest 906,936. periodsToPayoff 120                                                                                                                                                         |
| G4  | auto 1,000,000 · 0 · term 36                             | payment 27,778. Final 27,770. totalInterest 0. totalPaid 1,000,000. periodsToPayoff 36                                                                                                                                                                          |
| G5  | auto 1,000,000 · 0 · term 7                              | payment 142,857. Final 142,858. periodsToPayoff 7                                                                                                                                                                                                               |
| G6  | mortgage 20,000,000 · 600 · payment 150,000              | Row 0 scheduledPrincipal 50,000. Final payment 40,763. totalInterest 13,040,763. totalPaid 33,040,763. periodsToPayoff 221                                                                                                                                      |
| G7  | G1 + recurring 20,000 from 0                             | Row 0 payment 139,910, end 19,960,090. Final payment 70,208. totalInterest 15,187,618. periodsToPayoff 252                                                                                                                                                      |
| G8  | G1 + lump-sum 1,000,000 at 12                            | Row 12 interest 98,772, extraPrincipal 1,000,000, payment 1,119,910. totalInterest 19,086,138. periodsToPayoff 318                                                                                                                                              |
| G9  | G1 + recurring 20,000, Periods 12–23                     | totalInterest 22,121,289. periodsToPayoff 350                                                                                                                                                                                                                   |
| G10 | card 500,000 · 2,400 · minimum                           | Row 0 interest 10,000, payment 15,000. Row 1 interest 9,900, payment 14,850. Final payment 1,893. totalInterest 888,694. totalPaid 1,388,694. periodsToPayoff 234                                                                                               |
| G11 | card 500,000 · 2,400 · fixed 30,000                      | Final payment 14,333. totalInterest 114,333. periodsToPayoff 21                                                                                                                                                                                                 |
| G12 | card 500,000 · 2,400 · fixed 10,000                      | Row 0 payment 15,000 (MinimumPayment). Final payment 8,186. totalInterest 554,763. periodsToPayoff 96                                                                                                                                                           |
| G13 | card 2,000 · 2,400 · minimum                             | 1 row: interest 40, payment 2,040                                                                                                                                                                                                                               |
| G14 | card 150 · 1,200 · minimum                               | 1 row: interest 2 (tie 1.5), payment 152                                                                                                                                                                                                                        |
| G15 | G10 with Horizon 12                                      | 12 rows. Last end 443,192. totalInterest 113,615. totalPaid 170,423. periodsToPayoff null                                                                                                                                                                       |
| G16 | G10 + recurring 10,000 from 0                            | Row 0 payment 25,000. Final row scheduledPrincipal 2,352, extraPrincipal 5,055, payment 7,555. totalInterest 192,768. periodsToPayoff 40                                                                                                                        |
| G17 | card 100,000 · 0 · minimum                               | 40 rows of 2,500. totalInterest 0                                                                                                                                                                                                                               |
| G18 | G2 + lump-sum 5,000,000 at 0                             | 1 row: interest 10,417, scheduledPrincipal 36,761, extraPrincipal 2,463,239, payment 2,510,417                                                                                                                                                                  |
| G19 | card 0 · 2,400 · minimum                                 | rows [], totals 0, periodsToPayoff 0                                                                                                                                                                                                                            |
| G20 | G1 with Horizon 120                                      | 120 rows. Last end 16,737,160. totalInterest 11,126,360. totalPaid 14,389,200. periodsToPayoff null                                                                                                                                                             |
| G21 | mortgage 20,000,000 · 600 · payment 100,001, Horizon 600 | Row 0 scheduledPrincipal 1. Last end 19,996,512. totalInterest 59,997,112. totalPaid 60,000,600. periodsToPayoff null                                                                                                                                           |
| G22 | student 100 · 9,999 · term 600                           | payment 8. Rows 0–598 interest 8, scheduledPrincipal 0. Row 599 payment 108. totalInterest 4,800. periodsToPayoff 600                                                                                                                                           |
| G23 | mortgage 1,000,000,000 · 9,999 · term 600                | payment 83,325,000. Row 599 payment 1,083,325,000. totalInterest 49,995,000,000. periodsToPayoff 600                                                                                                                                                            |
| G24 | auto 1,000,000 · 600 · term 1                            | 1 row: interest 5,000, payment 1,005,000                                                                                                                                                                                                                        |
| G25 | auto 301 · 0 · term 600                                  | payment 1 (0.5017 rounds up). 301 rows of 1. totalPaid 301. periodsToPayoff 301 (< n, EC-18)                                                                                                                                                                    |

Horizon is 600 unless noted. Benchmarks for `scheduledPayment`: (20,000,000, 600, 360) → 119,910; (10,000,000, 600, 360) → 59,955; (30,000,000, 700, 360) → 199,591; (2,500,000, 500, 60) → 47,178; (3,000,000, 550, 120) → 32,558.

**Component tests and e2e:** none. No user journey changes.

## ADR impact

New draft ADR, written by Task 1:

```markdown
# 0018. Debt simulation model: monthly interest, exact payment derivation, one rounding per amount

- Status: Proposed
- Date: 2026-12-19

## Context

product.md §5 Debts (MVP) needs month-by-month DebtSchedules for revolving and amortized Debts, with ExtraPayments, matching published loan figures to the cent. ADR 0004 fixes Cents, bps and monthly Periods, and says to round once per Period. But a Period produces several whole-cent amounts (interest, a card's MinimumPayment), and an amortized payment is derived once from the annuity formula, whose `Math.pow` is only approximated by ECMAScript engines.

## Decision

- Timing: interest accrues on the start-of-Period balance (`B × apr / 120,000`), and the payment is made at the end of the Period. Card interest is compounded monthly, not daily (documented Assumption).
- Rounding: **one `roundCents()` per money amount per Period**, always from an exact rational: interest, and the MinimumPayment's 1% part. A `term` loan's scheduled payment is rounded once, at derivation. Exact rationals use BigInt. `ratioForRounding()` maps them onto a number in the same half-unit bucket, so `roundCents` stays the only rounding (half away from zero, ADR 0015).
- 0% APR `term` loans use `B / n`. The annuity formula is never evaluated (its denominator is 0).
- The final payment absorbs leftover cents: a `term` loan is paid off in at most n Periods. Any payment is capped at balance + interest, and extra beyond that is dropped.
- MinimumPayment = interest + 1% of the start balance, at least $25, capped at balance + interest. A fixed card payment never goes below it.
- ExtraPayments (`recurring`, `lump-sum`) go to principal. There is no recast: the regular payment stays the same, and the term shortens.
- Amortized Debts never negatively amortize: the schema rejects a payment ≤ the first Period's interest.

## Alternatives considered

- **Floating-point annuity (`Math.pow`)**: simpler, but results may differ across browsers and mis-round at half-cent boundaries.
- **Strictly one `roundCents` per Period**: impossible when a Period yields two whole-cent amounts. Rounding only interest would leave fractional minimums.
- **Daily card interest**: closer to statements, but costs 30× the computation for little educational gain (ADR 0004).
- **Recasting after extra payments**: lowers the payment instead of the term. Most US loans don't recast automatically, and it hides "debt-free sooner".
- **User-configurable minimum rule**: more realistic per issuer, but more inputs for beginners. It can be added later.

## Consequences

- Every DebtSchedule is reproducible to the cent and checked against an independent exact-rational reference (golden fixture).
- Totals can differ by cents from calculators that don't round interest monthly. The fixture documents this.
- Extreme inputs (tiny balances, near-100% APR, long terms) can derive a payment equal to the interest. The final payment then absorbs the whole balance.
- Revisit for daily interest, promotional or penalty APRs, adjustable rates, income-driven student plans, or configurable minimum rules.
```

## Approvals needed

- **`src/engine/__fixtures__/debts.ts`** (new golden fixture, protected path): approval before Task 5 writes it. Per CLAUDE.md, a later mismatch means the code is wrong. Changing an expected value needs approval.
- No dependency, tool-config, migration, dataset, CI or existing-ADR changes.

## Risks and open follow-ups

- **`ratioForRounding` is a new pattern** next to `roundCents`. ADR 0018 documents why it doesn't round. A reviewer should confirm it can never shift a value across a half-cent boundary (its property test checks this against BigInt rounding).
- **The tax engine uses float division** (`annualCentBps / 120_000`), which is correct at its tested magnitudes but not at the safe-integer ceiling. A follow-up could move `ratioForRounding` to `src/engine/` and reuse it in `tax/`. That is not done here (scope).
- **Degenerate payments** (G22, G23): a derived payment equal to the interest gives a flat balance and a huge final payment. This is mathematically consistent, but the UI spec should flag "this payment barely covers interest".
- **Monthly vs daily card interest**: totals are slightly lower than real statements. This must be a visible Assumption.
- **Scenario integration**: wrapping ExtraPayment into a general `Change`, adding Debts to FinancialProfile (with a migration if indexed), and Debt ↔ Asset Equity are later specs.

## Appendix: reference script (copied into the fixture header by Task 5)

Run with `python3 -I debt_reference.py`. It uses only the standard library and exact `fractions.Fraction`. It is independent of the TypeScript code.

```python
from fractions import Fraction as F
import math

def rnd(x):  # half away from zero (ADR 0015)
    s = -1 if x < 0 else 1
    a = abs(x); fl = math.floor(a)
    return s * (fl + 1 if a - fl >= F(1, 2) else fl)

def interest(b, apr):
    return rnd(F(b * apr, 120000))

def scheduled_payment(b, apr, n):
    if apr == 0:
        return rnd(F(b, n))                      # EC-1: no annuity division
    r = F(apr, 120000); g = (1 + r) ** n
    return rnd(b * r * g / (g - 1))

def simulate(debt, extras=(), horizon=600):
    # debt: {form, balance, apr, terms=('term', n)|('payment', m)} or {form, balance, apr, plan=('minimum',)|('fixed', f)}
    # extras: ('recurring', amount, from, until|None) | ('lump-sum', amount, at)
    b = debt["balance"]; rows = []; cum = 0
    payoff = 0 if b == 0 else None
    sched = scheduled_payment(b, debt["apr"], debt["terms"][1]) \
        if debt["form"] == "amortized" and debt["terms"][0] == "term" else None
    for p in range(horizon):
        if b == 0: break
        i = interest(b, debt["apr"]); owed = b + i
        if debt["form"] == "amortized":
            kind, val = debt["terms"]
            base = (owed if p == val - 1 else sched) if kind == "term" else val
        else:
            minimum = min(owed, max(2500, i + rnd(F(b, 100))))
            base = minimum if debt["plan"][0] == "minimum" else max(debt["plan"][1], minimum)
        base = min(base, owed)
        extra = 0
        for e in extras:
            if e[0] == "recurring" and p >= e[2] and (e[3] is None or p <= e[3]): extra += e[1]
            if e[0] == "lump-sum" and p == e[2]: extra += e[1]
        extra = min(extra, owed - base)
        pay = base + extra; cum += i; end = owed - pay
        rows.append(dict(period=p, startBalance=b, interest=i, scheduledPrincipal=base - i,
                         extraPrincipal=extra, payment=pay, endBalance=end, cumulativeInterest=cum))
        b = end
        if b == 0: payoff = p + 1; break
    return sched, rows, dict(totalInterest=sum(r["interest"] for r in rows),
                             totalPaid=sum(r["payment"] for r in rows), periodsToPayoff=payoff)
```
