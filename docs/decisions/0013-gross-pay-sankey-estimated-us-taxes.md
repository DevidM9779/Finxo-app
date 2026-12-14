# 0013. The Sankey starts at gross pay, with a simplified US tax estimate

- Status: Accepted
- Date: 2026-12-13

## Context
A key teaching goal is that pre-tax contributions (traditional 401(k), HSA) and benefits come out *before* taxes, which is why they cost less take-home pay than their face value. A Sankey that starts at take-home pay can't show this. However, Finxo is not a tax product, and exact US tax calculation (credits, itemizing, local taxes) is a deep rabbit hole.

## Decision
- The Sankey's leftmost Nodes are `income` at **gross pay**. Pre-tax Flows (traditional 401(k), HSA, pre-tax benefit premiums) branch off before `tax` Nodes, and the rest flows into the **Take-home pay** `pool`.
- Taxes are a **simplified estimate**, computed in the engine: federal income tax from the brackets and standard deduction for the user's filing status, FICA (Social Security + Medicare), and a **flat state percentage the user enters**.
- The user can override any tax amount, for example with figures from their pay stub. An override replaces the estimate.
- Tax Nodes are labeled as estimates, with their parameters visible as Assumptions. US-only in v1.

## Alternatives considered
- **Take-home pay only:** simplest, but loses the pre-tax 401(k) lesson that is central to the mission.
- **Gross pay with user-entered taxes only:** no tax logic to maintain, but beginners rarely know their tax amounts, which hurts the quick-start onboarding.
- **Full tax engine (credits, itemized deductions, all states, local taxes):** accurate, but huge scope, yearly maintenance across 50 states, and it edges toward tax advice.
- **Third-party tax API:** sends income data over the network, which violates ADR 0002.

## Consequences
- The pre-tax savings lesson is visible right in the main diagram.
- Federal brackets, standard deduction and FICA limits change yearly. The bracket tables need a source, a tax year label and an update policy (open question in product.md).
- Estimates can be off for complex situations. The override and "estimate" labeling cover this.
- The architecture map in CLAUDE.md needs an `engine/tax/` module (proposed separately).
- Revisit if overrides become the norm (the estimate isn't useful), or when supporting other countries.
