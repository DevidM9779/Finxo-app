# 0018. Debt simulation model: monthly interest, exact payment derivation, one rounding per amount

- Status: Accepted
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
