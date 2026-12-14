---
description: Run the architecture, spec and security/privacy reviewers in parallel on the current diff and return a PASS/FAIL report.
argument-hint: [spec folder] [base ref]
allowed-tools: Agent, Read, Glob, Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git merge-base:*), Bash(git rev-parse:*), Bash(git ls-files:*), Bash(ls:*), Bash(pnpm check)
---

# /factory-review: parallel review of the current change

Arguments: `$ARGUMENTS` (optional spec folder, optional base ref, in any order).

You orchestrate. You do **not** review the code yourself or edit anything.

## 1. Scope the diff

- Base: the base-ref argument if given. Otherwise `git merge-base HEAD main` when the current branch isn't `main`. Otherwise `HEAD`.
- The change set is `git diff <base>` (staged and unstaged) **plus untracked files** (`git ls-files --others --exclude-standard`).
- If both are empty, report "Nothing to review" and stop.

## 2. Resolve the active spec

In order: the spec-folder argument, then the `specs/*` folder whose name appears in the branch name, then the most recently modified `specs/*/spec.md`. If none is found, the spec-verifier is **SKIPPED**: say so and recommend `/spec`.

## 3. Launch the reviewers in parallel

In **one message**, start three Agent calls: `architecture-reviewer`, `spec-verifier` (unless skipped) and `security-privacy-reviewer`. Give each one:

- the base ref, and the exact commands to view the change: `git diff <base>`, `git diff <base> --stat`, `git ls-files --others --exclude-standard`
- the spec folder path
- the instruction: "Return your report in the exact output contract from your instructions."

While they run, run `pnpm check` yourself and record pass or fail (with the first failing lines).

## 4. Report

```
# Review: <branch> vs <base>
Spec: <path or SKIPPED> · Files changed: <n> · pnpm check: PASS/FAIL

## Overall: PASS | FAIL

| Reviewer | Verdict | Blockers | Warnings |
|---|---|---|---|
| Architecture | | | |
| Spec | | | |
| Security & privacy | | | |

## Blockers (must fix)
1. [Reviewer · B#] file:line: issue (rule source) → fix
## Warnings
## Spec coverage
<AC/EC matrix from the spec-verifier>
```

**Overall is PASS only if** every reviewer that ran returned PASS **and** `pnpm check` passed. Pass along the reviewers' findings without softening or adding to them. Mark findings that two reviewers both raised as duplicates. Don't fix anything: offer to fix the blockers if the user asks.
