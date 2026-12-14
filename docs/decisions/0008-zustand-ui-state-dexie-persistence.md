# 0008. Zustand for UI and session state, Dexie for persisted data

- Status: Accepted
- Date: 2026-12-13

## Context
Finxo has two kinds of state:
1. **Persisted data:** the FinancialProfile, Scenarios and settings, stored in IndexedDB (ADR 0002).
2. **UI/session state:** the selected Node, the active Scenario being edited, the toggle between today's dollars and nominal, open panels, in-progress drag values.

Mixing them causes bugs: two copies of the profile that disagree, or UI state saved by accident.

## Decision
- **Dexie is the source of truth for persisted data.** Components read it with `useLiveQuery` from `dexie-react-hooks`, which re-renders automatically when data changes. Writes go through repositories in `src/db/`.
- **Zustand holds UI and session state only.** Small stores, organized by feature, with selectors to limit re-renders.
- Persisted data is never copied into Zustand. A store may hold IDs or temporary drafts, which are committed through a repository.

## Alternatives considered
- **Redux / Redux Toolkit:** mature, but heavy for this app's needs. Also banned in CLAUDE.md.
- **MobX:** concise, but its observable "magic" makes data flow harder to follow. Banned.
- **Jotai / Recoil (atoms):** good for fine-grained state, but atoms spread across many files are harder for a learner to reason about. Recoil is unmaintained.
- **React Context + useReducer only:** no dependency, but every consumer re-renders on any change, which hurts during live Sankey drags.
- **TanStack Query over Dexie:** a server-cache tool. `useLiveQuery` already provides reactive reads from IndexedDB.

## Consequences
- A clear rule for where any piece of state lives. Reactive persisted data without hand-written sync code.
- Live dragging should update Zustand drafts and only commit to Dexie when the drag ends, to avoid write storms.
- Revisit if sync arrives (a sync engine may own persistence), or if cross-feature UI state grows complex enough to need a different model.
