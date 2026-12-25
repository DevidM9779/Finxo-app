# 005. Plan

## Approach

Engine first, then the screen from the inside out, so `pnpm check` stays green throughout:

1. The FlowGraph schema, the first payment of a Debt, and `buildFlowGraph` with its golden cases.
2. Shared pieces: percentage parsing, the dollar field moved out of onboarding, the profile hook, the bottom sheet.
3. The Sankey: layout, names and colors, diagram, sheet content, list, screen.
4. Routing: the Sankey becomes `/` and the form moves to `/start`.
5. Editing: amounts, then the tax settings.
6. The e2e journey.

**One graph, many views.** The diagram, the list, the breakdowns and the Shortfall line all read the same FlowGraph. No component adds up money on its own terms.

**Checked with a prototype.** A throwaway version of the layout was rendered at 375px with `sampleProfile` and cases F2, F4 and EC-11. It gave these results:

- Every touch area was at least 44px, with no overlaps, at diagram widths of 288, 343 and 736px.
- d3's own link path, drawn as a thick stroke, spills past the Nodes when a wide Flow bends sharply. Filled ribbons fix it, so Flows are ribbons (AC-12).
- With `nodeSort(null)` and `linkSort(null)`, d3-sankey keeps our order, so Nodes don't jump when an amount changes.

## Schemas (src/schemas)

`flowGraph.ts` (new):

- `NodeKindSchema`: `income`, `tax`, `pool`, `expense`, `debt`, `account`, `unallocated`, `shortfall`. `asset` is left out, because a FlowGraph never contains one.
- `FlowNodeSchema`: a discriminated union on `kind`. Every Node has `id` and `amount` (non-negative Cents, except the pool).

| `kind`                     | `id`                                          | Extra fields                                                                                    |
| -------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `income`                   | `gross-pay`, `other-income`, `employer-match` |                                                                                                 |
| `pool`                     | `take-home-pay`                               | `amount` is a `CentsSchema`: it may be negative                                                 |
| `tax`                      | `tax:<TaxComponent>`                          | `component`, `source` (`estimate` or `override`)                                                |
| `expense`                  | `expense:<group>`                             | `group`: an ExpenseCategory or `benefit-premiums`                                               |
| `debt`                     | `debt:<uuid>`                                 | `debtId`, `interest`, `minimumPayment` (only `revolving`)                                       |
| `account`                  | `account:<uuid>`                              | `accountId`, `contribution`, `employerMatch`, `preTax`. `amount` = contribution + EmployerMatch |
| `unallocated`, `shortfall` | same as `kind`                                |                                                                                                 |

- `FlowSchema`: `{ source, target, amount: PositiveCentsSchema }`, where `source` and `target` are Node ids.
- `FlowGraphSchema`: `{ taxYear, nodes, flows }`.

The TypeScript type is `FlowNode`, not `Node`. `Node` is also a DOM global, so a forgotten import would silently mean the wrong type.

The FlowGraph holds no names or copy. The UI looks names up in the profile.

## Engine (src/engine/cashflow)

```ts
/** A Debt's regular payment in Period 0, and what it is made of. */
firstDebtPayment(debt: ProfileDebt): {
  payment: Cents;
  interest: Cents;
  minimumPayment?: Cents;
};

/** The FlowGraph of Period 0, without Scenario Changes. */
buildFlowGraph(profile: FinancialProfile, table: TaxYearTable): FlowGraph;
```

**`firstDebtPayment.ts`** runs `simulateDebt(toDebtInput(debt, 1))` and reads row 0. No row means nothing is owed, so every amount is 0. `minimumPayment()` from `engine/loans` is added for a `revolving` Debt.

**`buildFlowGraph.ts`**, with G = total gross pay, D = PreTaxDeductions (pre-tax contributions + benefit premiums), T = the four taxes, O = OtherIncomes:

1. `estimateTaxes(toTaxInput(profile), table)` gives T and `takeHomePay` = G − D − T.
2. Take-home pay Node amount = `takeHomePay` + O.
3. Gross pay pays D first. The schema guarantees D ≤ G. It then pays the taxes in the order federal, Social Security, Medicare, state, each up to what is left. What remains flows to Take-home pay.
4. The unpaid part of a tax flows from Take-home pay to that tax.
5. Outflows = Expenses by category + Debt payments + contributions of Accounts that `preTaxKind()` reports as after tax.
6. Net = Take-home pay amount − outflows. Unallocated = max(0, net). Shortfall = max(0, −net), which flows into Take-home pay.
7. For each Account with an EmployerMatch, `employerMatch(contribution, pay, tiers)` flows from Employer match to the Account. `pay` is the linked Earner's gross pay, as in `toGrowthInput`.

- **Rounding:** none here. Every amount is already whole Cents from the tax, debt and match engines, and is only added or subtracted with `addCents` and `subtractCents`. They throw a `RangeError` outside the safe range (EC-8).
- Amounts of 0 produce no Flow.

## Persistence (src/db)

Unchanged: no migration and no new version. Reads use `profileRepository.load()` and writes use `profileRepository.update()`.

## Workers

None. One FlowGraph runs one tax estimate and at most 20 single-month debt simulations, so it runs on the main thread inside `useMemo`.

## UI (src/features, src/ui)

**Routes** (`src/app/App.tsx`, React Router in SPA mode)

| Path     | Screen                                      | If there is no profile              |
| -------- | ------------------------------------------- | ----------------------------------- |
| `/`      | `SankeyScreen`, up to 768px wide            | Redirect to `/start`                |
| `/start` | `OnboardingScreen`, up to 448px wide as now | Empty form. Saving navigates to `/` |
| other    | Redirect to `/`                             |                                     |

`App` wraps the routes in `BrowserRouter`. The routes are their own component, so tests can use `MemoryRouter`.

**Reading the profile** (`src/lib/useStoredProfile.ts`): wraps `useLiveQuery` and returns `loading`, `missing`, `invalid` or `ready` with the profile. It catches `StoredProfileInvalidError`, so no error boundary is needed (class components are banned). Both screens use it.

**State** (ADR 0008): `sankeyStore.ts` (Zustand) holds the selection only: a Node id, `tax-settings` or nothing. Profile data comes from Dexie. Form drafts live in React Hook Form.

**Layout** (`layout.ts`): `layoutFlowGraph(graph, width)` is pure and returns positioned Nodes and Flows in pixels.

- It drops Nodes without a Flow, and gives d3-sankey copies, because d3 changes its input.
- `sankeyLeft`, `nodeSort(null)`, `linkSort(null)`, node width 10, node padding 44.
- Height = 240 + 44 × (Nodes in the fullest column). Horizontal extent = 0 to width − 108. The last 108px hold the last column's names.
- A Node's touch area is 44px tall, centered on its name and as wide as the column, so it never overlaps its neighbor. The Node's box also reacts at its full height. (Changed in T11: a touch area as tall as the box would cover whole Flows, and AC-19 needs them to be tappable.)
- `flowRibbon(flow)` builds a closed path from `y0`, `y1` and `width`: two curves, one along each edge.
- `fitName(name, availableWidth)` shortens a name with "…", using 6.5px per character for 12px text.

**Screen at 375px** (343px of content):

```
Finxo
Your money each month
Estimated with 2026 tax rules · Single · 0% state tax  [Change]
State tax is set to 0%. Most states tax pay, so …
⚠ An estimated $550.83 a month more goes out than comes in.

█ Gross pay      █ Take-home pay   █ Housing
█ $8,000.00 ▒▒▒▒ █ $6,233.13  ▒▒▒▒ █ $500.00
█           ▒▒▒▒ █ 401(k)     ▒▒▒▒ █ Home loan
█           ▒▒▒▒ █ $740.00    ▒▒▒▒ █ $1,199.10
▪ Other income   █ Federal tax     █ Unallocated
  $400.00        █ $870.17         █ $3,234.03

▸ All amounts as a list
```

**Components in `src/features/sankey/`**

- `SankeyScreen.tsx`: states (loading, invalid, too large, no Flows, ready), the estimate line, the Shortfall line, a `role="status"` message.
- `SankeyDiagram.tsx`: the SVG. Each Node is a `<g role="button" tabIndex={0}>` that reacts to a tap, Enter and Space, with a transparent rectangle as its touch area. Flows react to a tap only. They are a shortcut, because every sheet can be reached from a Node.
- `AmountList.tsx`: a `<details>` element with headings and one 44px button per Node.
- `NodeSheet.tsx`: title, amount, breakdown, Tip, and the form if there is one.
- `AmountsForm.tsx` and `TaxForm.tsx`: React Hook Form with Zod.
- Pure helpers: `nodeNames.ts` (names and list headings), `nodeBreakdown.ts`, `tips.ts`, `editableAmounts.ts`.

`editableAmounts(profile, node)` returns a list of `{ id, label, amount, apply }`, where `apply(profile, amount)` returns a new profile. Save runs `apply` for the changed fields on the profile that `update()` just read, so an edit in another tab isn't overwritten. If the item no longer exists, `apply` returns the profile as it is.

Before an edit is stored, the `update()` callback also calls `buildFlowGraph` on the new profile. If it throws a `RangeError`, nothing is saved (EC-8).

**Shared pieces**

- `src/ui/sheet.tsx`: a bottom sheet on `<dialog>` with `showModal()`. The browser traps focus, handles Escape and restores focus.
- `src/ui/dollar-field.tsx` and `src/lib/dollarInput.ts`: moved out of `features/onboarding/` with no change in behavior.
- `src/ui/select.tsx`: a styled native `<select>`, 44px tall.
- `src/lib/percent.ts`: `parsePercent("5.25")` → 525 or `null`, `bpsToPercentString(525)` → "5.25". Both work on digits, like `parseDollars`.
- `src/lib/useElementWidth.ts`: the measured width from `ResizeObserver`, or 343 when it is missing.

**Colors** (`src/index.css`). The hues passed a color-blindness and contrast check in the order they touch in each column. In light mode, orange and aqua are below 3:1 against white, which is acceptable only because every Node also has a text label.

| Token                | Light     | Dark      |
| -------------------- | --------- | --------- |
| `--node-income`      | `#257de0` | `#338ced` |
| `--node-pool`        | `#257de0` | `#338ced` |
| `--node-tax`         | `#737373` | `#a3a3a3` |
| `--node-expense`     | `#f47230` | `#e76624` |
| `--node-debt`        | `#6a4ce2` | `#9887ef` |
| `--node-account`     | `#00b894` | `#00a888` |
| `--node-unallocated` | `#a3a3a3` | `#737373` |
| `--node-shortfall`   | `#dc3c3d` | `#dc3c3d` |

A Flow has the color of its target at 28% opacity, or of its source when it goes to Take-home pay. Names use the normal text color with a background-colored outline, so they stay readable on top of Flows.

## Files to touch

| Path                                                                                                   | New/Modify | Why                                          | Protected?                      |
| ------------------------------------------------------------------------------------------------------ | ---------- | -------------------------------------------- | ------------------------------- |
| `docs/product.md`                                                                                      | Modify     | Glossary                                     | No                              |
| `docs/decisions/0021-flow-graph.md`                                                                    | New        | Draft ADR                                    | New Proposed ADRs are allowed   |
| `src/schemas/flowGraph.ts`                                                                             | New        | FlowGraph                                    | No                              |
| `src/engine/cashflow/firstDebtPayment.ts`, `buildFlowGraph.ts`                                         | New        | The engine                                   | No                              |
| `src/engine/__fixtures__/flowGraphs.ts`                                                                | New        | Golden cases F1–F9                           | New fixtures are allowed        |
| `src/lib/percent.ts`, `dollarInput.ts`, `useStoredProfile.ts`, `useElementWidth.ts`                    | New        | Shared helpers                               | No                              |
| `src/ui/sheet.tsx`, `select.tsx`, `dollar-field.tsx`                                                   | New        | Shared components                            | No                              |
| `src/features/sankey/*`                                                                                | New        | The screen                                   | No                              |
| `src/features/onboarding/OnboardingScreen.tsx`, `onboardingFormSchema.ts`, `OnboardingScreen.test.tsx` | Modify     | Shared field, no card, navigate after saving | No                              |
| `src/app/App.tsx`, `src/app/App.test.tsx`                                                              | Modify     | Routes                                       | No                              |
| `src/index.css`                                                                                        | Modify     | Node colors                                  | No                              |
| `vitest.setup.ts`                                                                                      | Modify     | Stand-in for `showModal()` and `close()`     | No (only `vitest.config.ts` is) |
| `tests/e2e/smoke.spec.ts`                                                                              | Modify     | The journey changed                          | No                              |

## Tests

**Golden cases** in `src/engine/__fixtures__/flowGraphs.ts`. Reference: a separate Python script with exact fractions and no project code. It also reproduces the approved values of tax G1, G2, G3, G12 and G13 (IRS Rev. Proc. 2025-32, SSA wage base), debt G1, G10, G11 and G12, and the 24,000 EmployerMatch of spec 004. The fixture's header describes the formulas and sources, as in `debts.ts`.

| Case | Profile                                                                                            | Take-home pay Node | Unallocated | Shortfall |
| ---- | -------------------------------------------------------------------------------------------------- | ------------------ | ----------- | --------- |
| F1   | `sampleProfile`                                                                                    | 623,313            | 323,403     | 0         |
| F2   | `single`, gross 500,000, state 500 bps, housing 450,000                                            | 394,917            | 0           | 55,083    |
| F3   | `married-filing-jointly`, 1,600,000 + 600,000, state 400 bps, housing 300,000, debt G11            | 1,606,292          | 1,276,292   | 0         |
| F4   | `single`, gross 100,000, federal TaxOverride 200,000                                               | −107,650           | 0           | 107,650   |
| F5   | F4 plus an OtherIncome of 150,000                                                                  | 42,350             | 42,350      | 0         |
| F6   | `single`, gross 100,000, `401k` contribution 100,000, housing 20,000                               | −7,650             | 0           | 27,650    |
| F7   | `single`, gross 500,000, state 500 bps, `roth-401k` 30,000 matched 100% of 3% + 50% of 2% (20,000) | 394,917            | 364,917     | 0         |
| F8   | `single`, gross 0                                                                                  | 0                  | 0           | 0         |
| F9   | F2 with housing 394,917                                                                            | 394,917            | 0           | 0         |

**Property tests** (fast-check, with `profileArbitrary` from spec 004):

- the rules of AC-7 and the independence rules of AC-8, with no argument changed;
- `firstDebtPayment`: payment ≤ balance + interest, and payment ≥ MinimumPayment for a `revolving` Debt;
- layout: AC-10 for generated FlowGraphs and widths from 288 to 736;
- `parsePercent(bpsToPercentString(x))` = x for 0–10,000 bps;
- every `apply` of `editableAmounts` changes only its own amount.

`profileArbitrary` stays at or below $10M per amount, which the tax engine handles (spec 001, EC-10). A separate example covers the `RangeError`.

**Component tests** use `fake-indexeddb`, as today. jsdom has no `showModal()`, so `vitest.setup.ts` adds a minimal version that sets `open` and fires `close`. Focus, Escape and the backdrop are checked in Playwright, in a real browser.

**Existing tests that change.** Removing the card is an approved behavior change. In `OnboardingScreen.test.tsx`:

- "shows a shortfall when housing costs more than income" tests only the card. A `SankeyScreen` test with a real Shortfall replaces it (T15).
- "saves the amounts…" and "fills the form…" keep their other assertions and lose the card's.
- Tests that wait for "Saved on this device." wait for the navigation instead.

This replaces spec 004's AC-17 (the onboarding screen looks as before). The rest of spec 004 still holds.

**E2E** (`smoke.spec.ts`, all three Playwright projects): first visit → form → Sankey with the amounts of AC-14 → reload → set state tax to 5% → raise housing to 4,500 → Shortfall $550.83. It also checks 44px touch areas, no horizontal scrolling, Escape and focus.

## ADR impact

New file `docs/decisions/0021-flow-graph.md`. It supersedes nothing. It fills in what ADRs 0006 and 0013 left open.

```markdown
# 0021. FlowGraph: one balanced monthly graph derived from the FinancialProfile

- Status: Proposed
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
```

## Approvals needed

- **ADR 0021**: the draft starts as `Proposed`. Its status changes only when you accept it.
- **Removing the "Left after housing" card and its test**: approved with the navigation choice, and listed here because CLAUDE.md forbids deleting tests to make a suite pass.
- No protected path, dependency, tool config or migration is touched. No existing golden value changes.

## Risks and open follow-ups

- **Static hosting:** `/start` is a client-side route, so the host has to serve `index.html` for unknown paths. `vite dev` and `vite preview` already do.
- **Real profiles stay small until spec 006.** Until users can add Debts, Accounts and more Expenses, most of them see taxes, housing and Unallocated only. Unallocated can look large, and its Tip says why.
- **The `<dialog>` stand-in in jsdom** hides focus bugs, so the e2e test covers real focus behavior.
- **State tax defaults to 0%**, which understates taxes in most states. The note in AC-16 covers it for now. Asking during onboarding would be better, and belongs in the onboarding spec.
- **Quick-start amounts have no upper limit**, so a typo can be stored that the tax engine can't handle. EC-8 gives a way back.
- **The tax order in step 3** has no real-world meaning. It only matters when gross pay can't cover the taxes.
- **Follow-ups:** item forms (006), GlossaryTerms, live updates while typing, the FlowGraph of a Scenario, a recovery screen for invalid data.
