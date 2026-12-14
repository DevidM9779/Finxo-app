# 0004. Money as integer cents, rates as basis points, time as monthly periods

- Status: Accepted
- Date: 2026-12-13

## Context
Finxo simulates decades of compounding and amortization. JavaScript numbers are binary floating point, so `0.1 + 0.2 !== 0.3`. Tiny errors compound over 600 simulated months, and a mortgage table that drifts by cents from the bank's figures destroys trust. We also need one unit of time that fits loans, paychecks and contributions.

## Decision
- **Money** is an integer number of cents, typed as a branded `Cents` in `src/engine/money.ts`, the only place money primitives are defined. Conversion to and from dollars happens only at the UI boundary.
- **Rates** (APR, returns, inflation, tax rates) are integer **basis points** in schemas (1% = 100 bps). The engine converts them to decimals internally.
- **Time** is monthly **Periods** indexed from an injected start month. Annual inputs are converted to monthly.
- Within a Period the engine may compute with fractional intermediates. It rounds **once per Period** with `roundCents()` and nowhere else, so stored balances are always whole cents.

## Alternatives considered
- **Floating-point dollars:** simplest, but rounding errors compound invisibly and equality checks break. Banned in CLAUDE.md.
- **Decimal library (decimal.js, big.js):** exact decimal math, but every operation becomes a method call, it adds a dependency and slows the hot simulation loop, and it still needs a rounding policy. Integers with one rounding point give bank-like results more cheaply.
- **Percent as float (e.g. 0.0525):** ambiguous ("5.25" or "0.0525"?) and imprecise. Basis points are unambiguous integers.
- **Daily or yearly periods:** daily is more precise for credit-card interest but costs 30× the computation over 50 years for little educational gain. Yearly hides monthly payments and amortization detail.

## Consequences
- Results line up with real amortization tables and can be checked against golden fixtures.
- The branded type catches dollars/cents mix-ups at compile time.
- Monthly approximations (e.g. credit-card interest compounded monthly instead of daily) must be documented as assumptions.
- Revisit if a feature needs sub-monthly cash-flow timing (e.g. biweekly pay effects), or if values could exceed `Number.MAX_SAFE_INTEGER` cents (about $90 trillion, which is unlikely).
