# 0021. FlowGraph: one balanced monthly graph derived from the FinancialProfile

- Status: Accepted
- Date: 2026-12-24

## Context

ADR 0013 starts the Sankey at gross pay, and ADR 0006 draws it as React SVG with positions from d3-sankey. Open points: how Nodes and Flows are derived, what happens when more goes out than comes in, how taxes on a household with two Earners are drawn, and which payment a Debt receives. A Sankey only makes sense if every hub sends out what it receives, and real budgets often don't.

## Decision

- **Derived by the engine.** `buildFlowGraph(profile, table)` returns every Node and Flow of Period 0, without Scenario Changes. It reuses the tax, debt and EmployerMatch engines and never rounds. The FlowGraph is never stored.
- **Always balanced.** Take-home pay is the only hub. What isn't assigned goes to Unallocated. When outflows are higher, the difference comes in from Shortfall. At most one of the two is more than 0.
- **Taxes gross pay can't cover** (a high TaxOverride, or all pay deferred) flow from Take-home pay, whose amount may then be negative.
- **One Gross pay Node** for all Earners, because the tax estimate is for the household and can't be split fairly.
- **A Debt receives its full regular payment**, equal to Period 0 of its DebtSchedule.
- **EmployerMatch** is a separate source that flows into the Account. It is not part of gross pay.
- **Items at 0** keep their Node but have no Flow. A list view shows them, and is the accessible version of the diagram.
- **Flows are filled ribbons** built from d3-sankey's positions. Its stroked link path spills past the Nodes on wide, sharply bent Flows.
- **Modals use the native HTML `<dialog>` element** (`src/ui/sheet.tsx`), not a Radix component, so no new dependency is needed.

## Alternatives considered

- **One Node per Earner plus a Gross pay hub:** shows who earns what, but needs a fourth column at 375px.
- **Group Nodes only (Taxes, Expenses, Debts):** always fits one screen, but hides which debt or expense is large.
- **A message instead of a Shortfall Node:** simpler, but the hub would send out more than it receives.
- **Only the MinimumPayment for Debts:** Unallocated would then include money the user already pays.
- **Deriving the graph in React:** less code to move, but not testable on its own, and not reusable for Scenarios.

## Consequences

- The diagram, list and breakdowns always agree, because they read one FlowGraph.
- Taxes are paid from gross pay in a fixed order (federal, Social Security, Medicare, state). The order only shows when gross pay runs out.
- A profile at every list cap is about 2,500px tall and scrolls.
- Revisit when Scenarios need a FlowGraph for a later Period, or when Assets need Flows.
