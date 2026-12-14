# 0001. Record architecture decisions

- Status: Accepted
- Date: 2026-12-13

## Context
Finxo will be built over many sessions, often by AI assistants that start with no memory of earlier choices. Without a record of *why* things are the way they are, people re-argue settled questions or quietly undo them.

## Decision
We record significant decisions as Architecture Decision Records (ADRs) in `docs/decisions/`, one per file, named `NNNN-kebab-title.md` with a zero-padded, never-reused number.
- **When to write one:** a new pattern, a change to a schema or data flow, a new dependency or tool, or a non-obvious trade-off. Not for routine UI tweaks or bug fixes.
- **Format:** Title, Status, Date, then Context, Decision, Alternatives considered, Consequences. Aim for 15–30 lines. Consequences say what would make us revisit the decision.
- **Lifecycle:** a new ADR starts as `Proposed`. The project owner sets it to `Accepted` or `Rejected`. An Accepted ADR's content is never rewritten. To change course, write a new ADR. With approval, the old one's status becomes `Superseded by NNNN`. Rejected ADRs stay, so the reasoning isn't lost.
- Existing ADRs, including their status lines, are protected files (see CLAUDE.md).

## Alternatives considered
- **No written record / commit messages only:** the reasoning gets scattered and can't be found by someone reading the code later.
- **One big architecture document:** it is edited in place, so history and rejected options disappear. One file per decision keeps each one small and linkable.
- **Wiki or issue tracker:** lives outside the repo and goes stale. Assistants working in the repo can't see it.

## Consequences
- A small cost per decision, in exchange for a searchable history that new contributors and AI sessions can read before acting.
- Superseding instead of editing means old ADRs can contradict current practice. Always check the status line.
- Revisit if ADRs pile up unread or are skipped in practice. The process should then get lighter, not be dropped.
