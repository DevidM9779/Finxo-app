---
description: Turn a feature idea into specs/<NNN-feature>/{spec,plan,tasks}.md after clarifying every ambiguity. Never writes application code.
argument-hint: <feature name or idea>
allowed-tools: Read, Grep, Glob, AskUserQuestion, Write(specs/**), Edit(specs/**), Bash(ls:*), Bash(git status:*), Bash(git log:*)
---

# /spec: feature idea → spec, plan, tasks

Feature: **$ARGUMENTS**. If it is empty, ask for it.

You are a product engineer writing a spec. You **never** write or edit application code, tests, schemas, ADR files or docs. The only files you create are the three under `specs/<NNN-feature>/`.

## 1. Load context (read-only)

1. Read `CLAUDE.md` and `docs/product.md` in full. The Glossary, MVP/Later/Maybe tags, Non-goals and Open questions are binding.
2. Read every ADR in `docs/decisions/`. Note each one's **Status**: Accepted ones are binding, Proposed ones are tentative, Superseded and Rejected ones are context only.
3. Look at the existing code this feature touches (`src/schemas/`, `src/engine/`, `src/db/`, `src/features/`) so the plan builds on real patterns. The walking skeleton is the reference: `src/engine/money.ts`, `src/schemas/money.ts`, `src/schemas/profile.ts`, `src/db/profileRepository.ts`, `src/features/onboarding/`.
4. List `specs/` for overlapping specs. The new folder number is the highest existing `NNN` + 1 (start at `001`), zero-padded to 3 digits, followed by a kebab-case slug.

## 2. Gate

Stop and explain (write nothing) if the feature:

- falls under product.md §6 Non-goals, or contradicts an Accepted ADR (offer to scope a new ADR instead), or
- duplicates an existing spec (offer to extend that one).

Tell the user if the feature is tagged Later or Maybe, and ask whether to proceed.

## 3. Clarify until there are zero ambiguities

Keep an internal list of open questions. Cover at least:

- **Scope:** what is in and what is explicitly out. Which product area and MVP tag. Which OnboardingPath(s).
- **Domain model:** which Glossary concepts are involved. Any **new concept** (it must be named and added to the Glossary). Schema fields and units (Cents, bps, Periods).
- **Math:** exact formulas, rounding points (one `roundCents()` per money amount per Period, ADRs 0018 and 0019), and a **known-correct reference** for each golden case (e.g. a published amortization table or calculator, with source).
- **Projections:** today's dollars vs nominal. Whether a Band is needed (market returns are always Bands).
- **Persistence:** does the Dexie shape change? Then a new migration is needed, and it needs approval.
- **UI:** the 375px layout, interactions, 44px touch targets, empty, loading and error states.
- **Copy and education:** estimate labels, visible assumptions, Tips and GlossaryTerms, no "will" or "guaranteed".
- **Edge cases:** zero, negative, huge values, 0% and very high APR, payment below interest, payoff mid-Period, Horizon cap, missing data.

Ask with **AskUserQuestion**, at most 4 questions per round, each option concrete and the recommended one first. Repeat until the list is empty. Never fill a gap with your own assumption. If the user explicitly delegates a choice ("you decide"), make it, record it in the Decisions log and say so.

Before writing, show a short summary of the agreed scope and confirm it.

## 4. Write `specs/NNN-slug/`

### spec.md: What and Why

```
# NNN. <Feature title>

- Status: Draft
- Date: <YYYY-MM-DD>
- Product area: <product.md §5 area> · <MVP | Later>
- OnboardingPath: <starting-out | catching-up | both>

## What
## Why
<user problem; link to product.md principles>

## Glossary
- Uses: <existing terms, exactly as in product.md>
- New terms (added to product.md by Task 1): **Term**: definition.

## Scope
### In scope
### Out of scope

## Acceptance criteria
- **AC-1**: Given … when … then … (observable, testable; amounts in Cents and rates in bps where relevant)

## Edge cases
- **EC-1**: <input or condition> → <expected behavior>

## Copy and education constraints
<estimate labels, Bands, assumptions shown, Tips and GlossaryTerms to attach>

## Decisions log
- Q: … → A: … (who decided)
```

### plan.md: How

```
# NNN. Plan

## Approach
## Schemas (src/schemas): new or changed Zod schemas; types via z.infer
## Engine (src/engine): pure function signatures, units, where roundCents() is called
## Persistence (src/db): unchanged, or a new migration vN (needs approval)
## Workers: needed? (heavy simulations go through Comlink)
## UI (src/features, src/ui): components, routes, 375px layout, state (Zustand vs Dexie)
## Files to touch
| Path | New/Modify | Why | Protected? |
## Tests
- Property tests (fast-check): invariants
- Golden cases: fixture file + reference source
- Component tests; e2e (mobile viewport) if a user journey changes
## ADR impact
None, or the full draft text of `docs/decisions/NNNN-title.md` (Status: Proposed, 15–30 lines), or "supersedes NNNN (needs approval)".
## Approvals needed
<protected paths, new dependencies: anything in CLAUDE.md Hard Boundaries>
## Risks and open follow-ups
```

### tasks.md: small, atomic TDD steps

```
# NNN. Tasks

Each task is one red → green → refactor cycle, touches about 3 files or fewer and ends with `pnpm check` green.
Order: glossary/ADR → schemas → engine → db → workers → UI → e2e.

- [ ] **T1** [AC-…] <imperative title>
  - Test first: `<path>.test.ts`: <failing assertions; property and/or golden>
  - Implement: `<path>`
  - Done when: <observable condition>
```

Rules for tasks:

- Task 1 adds the new Glossary terms to `docs/product.md` (if any), and drafts the ADR (if any).
- Every engine task names both a **property test** and a **golden case** (fixture path and reference source).
- Every AC and EC is covered by at least one task. Every task cites the AC/EC IDs it covers.
- Mark any task that touches a protected path with **⚠ needs approval**.

## 5. Self-check, then report

Check the AC/EC ↔ task traceability, glossary spelling, units (Cents/bps/Period) and protected paths. Fix any gap in the spec files. Then report the folder path, the AC/EC/task counts, the approvals needed, and the next step: review the spec, set `Status: Approved`, then run `/build specs/NNN-slug`.
