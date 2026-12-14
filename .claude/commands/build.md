---
description: Execute a spec's tasks.md one task at a time with strict TDD; pnpm check after every task; stop after 3 failed attempts.
argument-hint: <spec folder, e.g. specs/001-credit-card-debt>
allowed-tools: Read, Grep, Glob, Edit, Write, AskUserQuestion, Bash(pnpm check), Bash(pnpm test:*), Bash(pnpm typecheck), Bash(pnpm lint), Bash(pnpm build), Bash(pnpm test:e2e:*), Bash(pnpm exec prettier:*), Bash(git status:*), Bash(git diff:*), Bash(ls:*)
---

# /build: implement a spec with TDD

Spec folder: **$ARGUMENTS**

## 0. Preflight

1. `spec.md`, `plan.md` and `tasks.md` must exist in the folder. If not, stop.
2. Read `CLAUDE.md`, the three spec files, every ADR the plan cites, and the code you'll touch.
3. If `spec.md` says `Status: Draft`, ask the user (AskUserQuestion) to approve it. On approval, set `Status: Approved`. The approved spec and tasks.md are the plan that CLAUDE.md's "use plan mode" rule calls for.
4. Run `pnpm check`. If it is already red, stop and report. Don't fix unrelated failures.
5. List the tasks marked **⚠ needs approval** and remind the user that they'll get a permission prompt for each protected write.

## 1. Loop: the first unchecked task in tasks.md

For **one** task at a time:

1. **Red:** write the test(s) named by the task first. Engine tasks need a fast-check **property test** and a **golden case** whose fixture cites its reference source. Run `pnpm test <path>` and confirm it fails _for the expected reason_.
2. **Green:** write the minimum code that passes, following the plan and CLAUDE.md (Cents/bps/Periods, pure engine, Zod types, Glossary names, mobile first, estimate copy).
3. **Refactor** while the tests are green.
4. **Gate:** run `pnpm check`. It must pass.
5. **Record:** tick the task (`- [x]`) in tasks.md and add an indented `- Done: <files touched>` line. Tell the user in one line, then go on to the next task.

**Attempts:** every red `pnpm check` (or a target test that won't pass) after you've made a fix is one attempt. **After 3 failed attempts on the same task, stop** and report: the task, what you tried each time, the trimmed failing output, your best hypothesis, and options for the user. Do not move on to the next task.

## 2. Stop and ask (don't improvise) when

- the spec is ambiguous or wrong, or a task can't be done as written. Never edit an AC to fit the code. Propose a spec change instead.
- a golden test disagrees with the code. Assume the code is wrong. Never change expected values without approval.
- you need a dependency, a tool-config change, a migration or another protected-path change that the plan didn't call out.
- the work would go beyond tasks.md (no unrelated refactors).

## 3. Never

Delete, skip, `.only` or weaken a test. Add `eslint-disable`, `@ts-ignore`, `@ts-expect-error` or `any`. Loosen types. Use floating-point dollars. Commit, push or switch branches (the user handles git).

## 4. Finish

When every task is ticked: run `pnpm check` and `pnpm build`, plus `pnpm test:e2e` if any task touched a user journey or e2e spec. Summarize the tasks done, the files changed, the approvals used and any follow-ups. Suggest `/factory-review $ARGUMENTS`.
