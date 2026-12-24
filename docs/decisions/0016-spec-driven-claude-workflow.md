# 0016. Spec-driven workflow with Claude Code commands, reviewers and guard hooks

- Status: Accepted
- Date: 2026-12-13

## Context
Most Finxo code is written with AI assistants. CLAUDE.md sets strict rules (Cents/bps, pure engine, TDD with property and golden tests, protected paths, estimate-only copy), but nothing enforces them during a session. Assistants also start with no memory of what was agreed for a feature.

## Decision
Features go through a project-local loop in `.claude/`:
- `/spec` clarifies a feature until there are no open questions, then writes `specs/NNN-slug/{spec,plan,tasks}.md`. It writes no code.
- `/build` runs tasks.md one task at a time with strict TDD and `pnpm check` after each task, and stops after 3 failed attempts.
- `/factory-review` runs three read-only, clean-context subagents in parallel (architecture, spec, security/privacy) and reports PASS/FAIL.
- Hooks: Prettier on every edited TS/TSX file. A PreToolUse guard sends writes to CLAUDE.md's protected paths to a permission prompt, or denies them when no human is present. New `Proposed` ADRs and new golden fixtures may be created.

## Alternatives considered
- **CLAUDE.md alone:** the rules are documented but not enforced, and specs aren't persisted.
- **CI-only checks:** these run after the fact and can't stop protected edits during a session.
- **A third-party spec framework:** it brings its own conventions that don't follow Finxo's Glossary and ADR process.

## Consequences
- Specs in `specs/` become the per-feature record next to the ADRs.
- The Bash guard is heuristic. CLAUDE.md remains the contract.
- Revisit if the loop adds more friction than it removes, or if reviewers produce mostly false positives.
