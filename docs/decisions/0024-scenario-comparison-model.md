# 0024. Scenario and Comparison: a timeline of amounts, and the gap per simulated market

- Status: Proposed
- Date: 2026-12-27

## Context

A Scenario's Changes are stored (ADR 0020), but nothing applies them. Open points: how amounts and taxes change partway through a Projection; how to compare two Bands without showing one market number (ADR 0011); what happens when contributions become more than gross pay, which spec 004 left to this step; and how a user adds an Account when a Change can only point to an existing one.

## Decision

- **One simulation.** The Baseline is a Scenario without Changes. Both use the same function, seed and Horizon.
- **A timeline.** Expense and contribution Changes split the Projection into segments with fixed amounts in the Start month's dollars. Taxes are estimated once per segment, so a pre-tax contribution lowers them. Later years keep the rules of ADR 0023.
- **ExtraPayments** go to the debt engine and stay fixed in Nominal, like the regular payment.
- **The NetWorthGap is taken per MarketPath**, then as a Band. The Comparison shows it next to both Net worth Bands, and its chart shows only the gap.
- **Budget:** a Scenario may cost more than there is. The rules for negative SpareCash apply, and the screen says so.
- **Gross pay is a limit.** Pre-tax contributions plus benefit premiums can't be more than gross pay in any segment. A Save in the Scenario is refused. An edit of the real numbers never is: the Comparison then pauses and says why. The check is not part of the profile's schema.
- **A new Account** is stored in the profile with a balance and contribution of 0, plus a contribution Change. A new `savings` Account counts as all cash, like the simulated pot it can replace, so the Baseline stays the same.

## Alternatives considered

- **Subtracting the medians, or percentile by percentile:** simple, but one is a single market number, and neither is a difference that any market produced.
- **Overlaying both Bands in the chart:** familiar, but the ranges are much wider than the effect, so the lines touch.
- **Keeping the taxes of the Baseline:** simpler, but hides that pre-tax saving costs less than it puts in.
- **Validating the Scenario in the schema:** one rule in one place, but a what-if would block entering a lower salary or restoring a Backup.
- **Capping contributions silently:** always gives a result, but not for what the user entered.
- **A fourth kind of Change, `new-account`:** keeps the profile clean, but needs new links, form rules and Backup handling for one case.

## Consequences

- A Comparison takes about twice as long as a Baseline Projection.
- Accounts that were only tried out stay in "Your numbers" with 0 until the user removes them.
- Users can't get the gap by subtracting the rows they see. The screen explains why.
- Revisit for several Scenarios, Changes to income, or a Sankey with the Changes applied (ADR 0021).
