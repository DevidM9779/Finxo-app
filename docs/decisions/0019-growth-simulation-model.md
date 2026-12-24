# 0019. Growth simulation model: shared MarketPaths, wrap-around blocks, deterministic roots

- Status: Accepted
- Date: 2026-12-23

## Context
ADR 0011 asks for percentile Bands from a block bootstrap of historical real returns, and ADR 0012 for a static US dataset. They leave open the sampling details, how several Accounts combine, how contributions grow, how annual returns become monthly, and whether the dataset may be bundled. Percentiles don't add up, so summing each Account's p10 misstates the total. `Math.pow` may differ between JavaScript engines, which would make the same seed give different Cents.

## Decision
- **Dataset:** Damodaran's nominal returns (1928–2025, bps) and BLS December CPI-U. The author states "no strings attached". SOURCES.md quotes the terms and credits both sources. The engine receives the dataset as an argument.
- **MarketPath:** each run samples 50 years in blocks (default 1,000 runs, 5-year blocks). Blocks wrap from the last year to the first, so every year is equally likely. All Accounts in a run share one MarketPath, and the total has its own Band.
- **Comparability:** paths depend only on the seed and bootstrap settings, never on the Horizon or Accounts. Baseline and Scenario use the same seed and face the same markets.
- **Monthly growth:** constant-mix real return × inflation, then a twelfth root built from `+ − × ÷` and `Math.sqrt` only.
- **Contributions** arrive at the end of the Period and rise smoothly with ContributionGrowth (default: inflation). EmployerMatch has 1–3 tiers.
- **Rounding:** one `roundCents()` per money amount per Period (as in ADR 0018). This refines ADR 0004's "once per Period", because each Period yields several whole-cent amounts per Account: contribution, pay, EmployerMatch and growth. Percentiles use the nearest rank, so they are real simulated balances.
- **Views:** results carry both Today's dollars and Nominal. Today's dollars are deflated from the rounded Nominal amounts, then rounded once.
- **RNG:** mulberry32, seeded with an unsigned 32-bit integer. It uses only exact 32-bit integer operations, so every device gets the same sequence. It is not for cryptography. Replacing it changes every Band.
- **`src/data/` also holds TypeScript:** a loader that parses the JSON with Zod, and the golden tests that need the real dataset. Engine code and engine tests may not import data (ADR 0014).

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
