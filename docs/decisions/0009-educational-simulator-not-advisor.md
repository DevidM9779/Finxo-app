# 0009. Position Finxo as an educational simulator, not a financial advisor

- Status: Accepted
- Date: 2026-12-13

## Context
Finxo shows people the consequences of financial choices, which comes close to telling them what to do. In the US, personalized investment advice is regulated: giving it for compensation can require registration as an investment adviser (SEC/state). Beyond the legal risk, projections of market returns are inherently uncertain. Presenting a single confident number would be dishonest, and dangerous for beginners who may over-trust it.

## Decision
- Finxo explains how money mechanics work and shows consequences. It **never recommends specific securities, funds or financial products**.
- Every Projection is labeled as an **estimate**, and its Assumptions (inflation, return dataset, tax estimate, target age) are visible and editable.
- Market-dependent results are shown as **Bands** (ranges), never as one number (see ADR 0011).
- Copy never says "will" or "guaranteed". It uses words like "estimated", "could", and "in this simulation".
- Tips and Insights describe general principles and arithmetic consequences (e.g. "unpaid card balances compound at your APR"), not personal instructions to buy or sell something.

## Alternatives considered
- **Robo-advisor-style recommendations ("put 80% in fund X"):** feels helpful, but it is regulated advice, adds liability, and teaches people to follow instructions instead of understanding.
- **Single "expected" projection line:** simpler UI, but it implies a certainty that doesn't exist and hides sequence-of-returns risk.
- **Heavy disclaimers with advisory-style content:** legal fine print doesn't fix misleading UX, and users skip it.

## Consequences
- This protects the product legally and keeps it honest. It fits the mission of teaching rather than directing.
- Copy and UI need review discipline: "will", personal buy/sell instructions and single-number market projections are defects.
- Some users will want "just tell me what to do". We answer with comparisons and consequences, not directives.
- Revisit (with legal counsel) only if we ever consider personalized advice, affiliate or partner product offers, or regulated features.
