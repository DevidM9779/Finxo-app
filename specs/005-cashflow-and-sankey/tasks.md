# 005. Tasks

Each task is one red → green → refactor cycle, touches about 3 files or fewer and ends with `pnpm check` green.
Order: glossary/ADR → schemas → engine → shared pieces → Sankey → routing → editing → e2e. There are no database or worker tasks, and no task touches a protected path.

`sampleProfile` and `profileArbitrary` come from spec 004. F1–F9 are the golden cases in plan.md "Tests". Debt and tax golden IDs refer to the existing fixtures.

- [x] **T1** [AC-26] Update the Glossary and draft ADR 0021
  - Test first: none (docs only).
  - Implement:
    - `docs/product.md` §3: add FlowGraph, Unallocated and Shortfall. Change Node and Flow, exactly as in spec.md.
    - `docs/decisions/0021-flow-graph.md`: the draft text from plan.md "ADR impact".
  - Done when: both files match spec.md and plan.md, no existing ADR is touched, and `pnpm check` is green.
  - Done: `docs/product.md`, `docs/decisions/0021-flow-graph.md`

- [x] **T2** [AC-9] Add the FlowGraph schema
  - Test first: `src/schemas/flowGraph.test.ts`:
    - each of the 8 kinds parses with its own fields, and `asset` is rejected;
    - only the `pool` accepts a negative amount;
    - a Flow of 0 or −1 is rejected;
    - `group` accepts the 10 ExpenseCategories and `benefit-premiums`, and rejects `rent`.
  - Implement: `src/schemas/flowGraph.ts`
  - Done when: tests pass, and every type comes from `z.infer`.
  - Done: `src/schemas/flowGraph.ts`, `src/schemas/flowGraph.test.ts`

- [x] **T3** [AC-6, EC-4, EC-5, EC-6] Compute a Debt's first payment
  - Test first: `src/engine/cashflow/firstDebtPayment.test.ts`:
    - golden: G1, G10, G11, G12, G13, G19 and G24 in `src/engine/__fixtures__/debts.ts` give their Period 0 payment and interest. G19 (balance 0) gives 0 for every amount. Reference: the exact-rational script in spec 002.
    - G11 has a MinimumPayment of 15,000. An amortized Debt has none.
    - property: payment ≤ balance + interest; interest ≤ payment; payment ≥ MinimumPayment for a `revolving` Debt.
  - Implement: `src/engine/cashflow/firstDebtPayment.ts`
  - Done when: tests pass, and no payment rule is repeated outside `engine/loans`.
  - Done: `src/engine/cashflow/firstDebtPayment.ts`, `src/engine/cashflow/firstDebtPayment.test.ts`

- [x] **T4** [AC-1, AC-3, AC-5, AC-9, EC-2, EC-7] Build the FlowGraph when pay covers everything
  - Test first: `src/engine/cashflow/buildFlowGraph.test.ts`:
    - golden: F1, F3 and F7 give exactly the expected Nodes and Flows, in order. Fixture: `src/engine/__fixtures__/flowGraphs.ts`, written once with all nine cases, because the guard hook protects it as soon as it exists. Reference: the independent script described in plan.md.
    - an Expense, contribution or OtherIncome of 0 has a Node and no Flow;
    - a TaxOverride of 0 gives a tax Node at 0 with `source: 'override'`;
    - two Expenses in one category share a Node with their sum;
    - property: the result parses with `FlowGraphSchema`, Nodes are in the order of AC-9, and ids are unique.
  - Implement: `src/engine/cashflow/buildFlowGraph.ts`, `src/engine/__fixtures__/flowGraphs.ts`
  - Done when: tests pass, and the file contains no rounding.
  - Done: `src/engine/cashflow/buildFlowGraph.ts`, `src/engine/cashflow/buildFlowGraph.test.ts`, `src/engine/__fixtures__/flowGraphs.ts` (new, with all nine cases)

- [x] **T5** [AC-2, AC-4, AC-7, AC-8, EC-1, EC-3, EC-8] Balance the FlowGraph with Shortfall and unpaid taxes
  - Test first: `src/engine/cashflow/buildFlowGraph.test.ts`:
    - golden: F2, F4, F5, F6, F8 and F9 from the same fixture and reference;
    - property: every rule of AC-7;
    - property: changing Scenarios, Assets, birth year, target age or growth Assumptions gives an equal FlowGraph, and nothing is mutated;
    - gross pay at the largest safe integer throws a `RangeError`.
  - Implement: `src/engine/cashflow/buildFlowGraph.ts`
  - Done when: tests pass for all nine cases.
  - Done: `src/engine/cashflow/buildFlowGraph.ts`, `src/engine/cashflow/buildFlowGraph.test.ts`

- [x] **T6** [AC-22, EC-18] Parse and format percentages
  - Test first: `src/lib/percent.test.ts`:
    - "0", "5", "5.2", "5.25", "20" and "5%" give 0, 500, 520, 525, 2,000 and 500;
    - "", "5.125", "-1", "abc" and "1,5" give `null`;
    - 525 → "5.25", 500 → "5", 520 → "5.2";
    - property: parsing a formatted rate gives the same bps for 0–10,000.
  - Implement: `src/lib/percent.ts`
  - Done when: tests pass, without floating-point math.
  - Done: `src/lib/percent.ts`, `src/lib/percent.test.ts`

- [x] **T7** [AC-21] Share the dollar field
  - Test first: `src/lib/dollarInput.test.ts`: "1,250" → 125,000; "0" → 0; "" and "abc" give the two existing messages. The existing onboarding tests stay unchanged and green.
  - Implement: move `dollarInput` to `src/lib/dollarInput.ts` and `DollarField` to `src/ui/dollar-field.tsx`. Update the imports in `src/features/onboarding/`.
  - Done when: the onboarding screen looks and behaves as before.
  - Done: `src/lib/dollarInput.ts` and its test, `src/ui/dollar-field.tsx`, `src/features/onboarding/OnboardingScreen.tsx`, `src/features/onboarding/onboardingFormSchema.ts`

- [x] **T8** [AC-13, EC-9, EC-21] Read the stored profile without crashing
  - Test first: `src/lib/useStoredProfile.test.tsx`:
    - `loading` first, then `missing` on an empty database, or `ready` with the profile;
    - `invalid` when the stored row fails validation, and the row stays as it was;
    - a later `profileRepository.update()` gives the new profile.
  - Implement: `src/lib/useStoredProfile.ts`
  - Done when: tests pass, and no error reaches React.
  - Done: `src/lib/useStoredProfile.ts`, `src/lib/useStoredProfile.test.tsx`

- [x] **T9** [AC-10, AC-11, AC-12, EC-11, EC-12] Lay out the FlowGraph
  - Test first: `src/features/sankey/layout.test.ts`:
    - F1 at 343px: height 548, 3 columns, Nodes in the order of AC-9;
    - the profile of EC-11: 51 rows and 2,484px;
    - a 1-Cent Flow next to 10,000,000 Cents is 1px thick;
    - `flowRibbon` starts at the source's right edge and ends at the target's left edge;
    - Nodes without a Flow are left out, and the FlowGraph isn't mutated;
    - property: AC-10 for generated FlowGraphs and widths from 288 to 736.
  - Implement: `src/features/sankey/layout.ts`
  - Done when: tests pass.
  - Done: `src/features/sankey/layout.ts`, `src/features/sankey/layout.test.ts`

- [x] **T10** [AC-15, AC-18, EC-10, EC-13] Name the Nodes and shorten long names
  - Test first: `src/features/sankey/nodeNames.test.ts`:
    - every fixed name in spec.md, for all tax components and expense groups;
    - Debts and Accounts use the user's name;
    - every Node of F1 falls under exactly one list heading, in the order of spec.md;
    - `fitName` keeps a name that fits, and shortens "Credit card with a long name" with "…" at 85px and 108px.
  - Implement: `src/features/sankey/nodeNames.ts`, Node color tokens in `src/index.css`
  - Done when: tests pass, and each color has a light and a dark value.
  - Done: `src/features/sankey/nodeNames.ts`, `src/features/sankey/nodeNames.test.ts`, `src/index.css`

- [x] **T11** [AC-12, AC-15, AC-19, EC-10, EC-13] Draw the diagram
  - Test first: `src/features/sankey/SankeyDiagram.test.tsx`:
    - F1 shows 17 buttons, each named like "Housing, $500.00 a month";
    - tap, Enter and Space on a Node call `onSelect` with its id;
    - tapping a Flow selects its target, or its source for Other income and Shortfall;
    - `<b>Rent</b>` as a name is plain text;
    - without `ResizeObserver`, the width is 343.
  - Implement: `src/features/sankey/SankeyDiagram.tsx`, `src/lib/useElementWidth.ts`
  - Done when: tests pass, and every color comes from a token.
  - Done: src/features/sankey/SankeyDiagram.tsx, SankeyDiagram.test.tsx, layout.ts, layout.test.ts, src/lib/useElementWidth.ts, plan.md (touch area)

- [x] **T12** [AC-19, AC-25] Add the bottom sheet and the selection store
  - Test first:
    - `src/ui/sheet.test.tsx`: opens with its title as the accessible name. Close and a tap on the backdrop call `onClose`, and a tap inside doesn't.
    - `src/features/sankey/sankeyStore.test.ts`: select a Node, select the tax settings, clear. The state has no other data.
  - Implement: `src/ui/sheet.tsx`, `src/features/sankey/sankeyStore.ts`, a `showModal()` and `close()` stand-in in `vitest.setup.ts`
  - Done when: tests pass, and the Close button is at least 44px.
  - Done: src/ui/sheet.tsx, sheet.test.tsx, src/features/sankey/sankeyStore.ts, sankeyStore.test.ts, vitest.setup.ts

- [x] **T13** [AC-20, AC-24, EC-4, EC-5] Show the breakdown and Tip of a Node
  - Test first:
    - `src/features/sankey/nodeBreakdown.test.ts`: every row of the breakdown table for F1. Take-home pay lists 800,000, 70,000, 146,687 and 40,000, then 155,000, 134,910, 10,000 and 323,403. F2 shows the Shortfall instead of Unallocated.
    - `src/features/sankey/tips.test.ts`: the Tip for each sheet in spec.md, including a Debt with no interest and one with balance 0. No Tip contains "will" or "guaranteed".
    - `src/features/sankey/NodeSheet.test.tsx`: name, amount, breakdown and Tip for a card, and the line for a fixed payment below the minimum. A read-only sheet has no Save button.
  - Implement: `src/features/sankey/nodeBreakdown.ts`, `tips.ts`, `NodeSheet.tsx`
  - Done when: tests pass.
  - Done: src/features/sankey/nodeBreakdown.ts, tips.ts, NodeSheet.tsx, their tests, __fixtures__/goldenGraph.ts

- [x] **T14** [AC-18, EC-2] Add the list view
  - Test first: `src/features/sankey/AmountList.test.tsx`: closed at first. Opened, F1 shows all 18 Nodes under their headings, with State tax at $0.00. Each row selects its Node.
  - Implement: `src/features/sankey/AmountList.tsx`
  - Done when: tests pass, and each row is at least 44px tall.
  - Done: src/features/sankey/AmountList.tsx, AmountList.test.tsx

- [x] **T15** [AC-14, AC-16, AC-17, AC-20, EC-1, EC-3, EC-8, EC-9, EC-14] Put the Sankey screen together
  - Test first: `src/features/sankey/SankeyScreen.test.tsx`, with a profile in the database:
    - F1: the diagram, the estimate line and the note about 0% state tax. The note is gone with a state rate of 500 or a state TaxOverride.
    - F2: the Shortfall line and Node with $550.83. F9: neither Shortfall nor Unallocated is drawn.
    - F8: the empty message, and its button opens the Gross pay sheet;
    - an invalid row and a too-large amount show their messages, and the second one links to `/start`;
    - tapping a Node opens its sheet, and the sheet closes when the item is removed from the database.
  - Implement: `src/features/sankey/SankeyScreen.tsx`
  - Done when: tests pass, and no copy uses "will" or "guaranteed".
  - Done: src/features/sankey/SankeyScreen.tsx, SankeyScreen.test.tsx, nodeNames.ts (FilingStatus names), src/ui/unreadable-profile.tsx

- [x] **T16** [AC-13, AC-14, EC-9, EC-20, EC-21] Make the Sankey the home page
  - Test first:
    - `src/app/App.test.tsx`: no profile → the form at `/start`; a profile → the Sankey at `/`; `/start` with a profile → the filled form; an unknown URL → `/`; "Loading…" before any redirect.
    - `src/features/onboarding/OnboardingScreen.test.tsx`: saving navigates to `/`. The assertions about the "Left after housing" card go, as listed in plan.md "Tests". Every other assertion stays.
  - Implement: `src/app/App.tsx`, `src/features/onboarding/OnboardingScreen.tsx`
  - Done when: tests pass, and the card and its helper code are gone.
  - Done: src/app/App.tsx, App.test.tsx, src/features/onboarding/OnboardingScreen.tsx, OnboardingScreen.test.tsx (card and its test removed, as approved)

- [x] **T17** [AC-21, AC-24, EC-14] List the editable amounts of a Node
  - Test first: `src/features/sankey/editableAmounts.test.ts`:
    - `sampleProfile`: the fields and current amounts of every Node, and none for the read-only sheets of AC-24;
    - a card with a `fixed` plan and a loan with a `payment` each have one field;
    - an id that no longer exists leaves the profile equal;
    - property: applying an amount changes only that amount, and applying the current amount changes nothing.
  - Implement: `src/features/sankey/editableAmounts.ts`
  - Done when: tests pass.
  - Done: src/features/sankey/editableAmounts.ts, editableAmounts.test.ts

- [x] **T18** [AC-21, AC-23, EC-8, EC-15, EC-16, EC-17, EC-19] Edit amounts in the sheet
  - Test first: `src/features/sankey/AmountsForm.test.tsx` and `SankeyScreen.test.tsx`:
    - changing housing to 600 saves it, closes the sheet, shows "Saved on this device." and updates the diagram;
    - only changed fields are written: an edit made elsewhere to another Expense survives;
    - gross pay below the pre-tax deductions, a loan payment below the interest and a card payment of 0 each show the schema's message, keep the typed value and store nothing;
    - an amount that makes the engine throw shows "That amount is too large to estimate.";
    - closing without saving drops the changes;
    - setting the tapped Node to 0 moves focus to the heading.
  - Implement: `src/features/sankey/AmountsForm.tsx`, `NodeSheet.tsx`, `SankeyScreen.tsx`
  - Done when: tests pass, and every write goes through `profileRepository.update()`.
  - Done: src/features/sankey/AmountsForm.tsx, AmountsForm.test.tsx, saveEdit.ts, NodeSheet.tsx, NodeSheet.test.tsx, SankeyScreen.tsx, SankeyScreen.test.tsx, vitest.setup.ts (focus)

- [x] **T19** [AC-16, AC-22, AC-23, EC-7, EC-16, EC-18] Edit the tax settings
  - Test first: `src/features/sankey/TaxForm.test.tsx`:
    - the profile of AC-14 with a state rate of 5% → Take-home pay $3,949.17 and Unallocated $2,448.67;
    - a federal TaxOverride of 400 is used and marked as the user's own amount. Clearing it brings the estimate back, and 0 stays an override.
    - "Change" opens the form without a TaxOverride field;
    - the rates of EC-18 are accepted or refused with the message;
    - `single` with two Earners is refused with the schema's message.
  - Implement: `src/features/sankey/TaxForm.tsx`, `src/ui/select.tsx`, `src/features/sankey/NodeSheet.tsx`
  - Done when: tests pass.
  - Done: src/features/sankey/TaxForm.tsx, TaxForm.test.tsx, src/ui/select.tsx, NodeSheet.tsx, NodeSheet.test.tsx, SankeyScreen.tsx, SankeyScreen.test.tsx

- [x] **T20** [AC-10, AC-11, AC-13, AC-14, AC-17, AC-19, AC-22, AC-25, EC-13] Cover the journey end to end
  - Test first: `tests/e2e/smoke.spec.ts`, on all three Playwright projects:
    - opening `/` shows the form. Saving 5,000 and 1500.50 opens the Sankey with the amounts of AC-14, and a reload shows them again.
    - a state rate of 5% changes Unallocated to $2,448.67. Raising housing to 4,500 shows a Shortfall of $550.83.
    - every Node's touch area is at least 44px tall, and the page doesn't scroll sideways, also at 320px;
    - Escape closes the sheet and focus returns to the Node;
    - no request leaves the app's own origin.
  - Implement: only fixes that the test reveals.
  - Done when: `pnpm check`, `pnpm build` and `pnpm test:e2e` are green.
  - Done: tests/e2e/smoke.spec.ts, src/ui/sheet.tsx and sheet.test.tsx (Escape), src/ui/select.tsx (44px in Safari)
