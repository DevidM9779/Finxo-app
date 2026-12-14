# 0011. Projections: today's dollars by default, market returns as historical Bands

- Status: Accepted
- Date: 2026-12-13

## Context
Projections run up to 50 years. In nominal dollars, "$2.1M at 67" sounds rich but might buy what about $800k buys today, which misleads beginners. Market returns are uncertain and their order matters (a crash just before retirement is worse than one at 25). ADR 0009 requires ranges, not single numbers.

## Decision
- Projections display **today's dollars** by default, deflated by the inflation Assumption. A visible toggle switches to **nominal**. The engine simulates in nominal terms and converts for display.
- Market-dependent results (Account growth, Net worth) are **Bands**: 10th / 50th / 90th percentile, labeled pessimistic / median / optimistic.
- Bands come from **historical return sequences**: many runs sample annual real returns per asset class from the bundled dataset (ADR 0012) as contiguous blocks (block bootstrap), using a seeded RNG. Each Account's return is weighted by its allocation. Nominal results apply the inflation Assumption on top of the sampled real returns, so both views stay consistent.
- Debts, taxes and cash Flows are deterministic. Only market returns vary.
- Band runs execute in a Web Worker (Comlink). The median path can be computed on the main thread for instant feedback while dragging.

## Alternatives considered
- **Nominal by default:** matches account statements, but makes long horizons look far better than they are. It stays available as a toggle.
- **Three fixed average rates (e.g. 4/6/8%):** simple and fast, but hides sequence risk and isn't grounded in observed history.
- **Parametric Monte Carlo (normal or lognormal returns):** flexible, but its assumptions understate fat tails, and it outputs "probability of success" figures that invite over-trust.
- **Rolling historical windows only:** very transparent, but too few distinct 40–50 year windows exist since 1928 to give stable percentiles. Block bootstrap keeps realistic streaks of good and bad years while giving enough runs.

## Consequences
- Honest, ranged outputs grounded in real history, with less risk of users being dazzled by big nominal numbers.
- More computation: the number of runs and the block length are tunable Assumptions and must be documented.
- The past doesn't guarantee the future. The UI must say so near every Band.
- Revisit if Band computation is too slow on low-end phones, or if users consistently misread percentiles.
