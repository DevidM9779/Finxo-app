# 0005. A pure, deterministic financial engine

- Status: Accepted
- Date: 2026-12-13

## Context
The financial math (loans, growth, cash flow, scenarios, taxes) is Finxo's core and its biggest risk: a wrong number teaches a wrong lesson. The math must be easy to test exhaustively, reproducible, and runnable both on the main thread (instant feedback while dragging) and in Web Workers (historical-sequence Bands).

## Decision
`src/engine/` is pure TypeScript:
- No React, DOM, Dexie, `fetch` or other IO. It imports only `src/schemas/` and itself, which ESLint enforces.
- No hidden inputs. It never calls `new Date()` or `Math.random()`. The start month and a seeded RNG are passed in.
- Functions are pure: the same inputs always give the same outputs, with no mutation of arguments.
- Every engine change ships with property tests (fast-check, e.g. principal + interest = payment, balances never negative) and golden cases checked against known-correct references in `src/engine/__fixtures__/`.
- Heavy runs are wrapped by thin Comlink entry points in `src/workers/`. The engine itself knows nothing about workers.

## Alternatives considered
- **Math inside React components or hooks:** quick to start, but untestable without rendering, tangled with UI state, and impossible to move to a worker.
- **Class-based services with internal state:** familiar OOP, but hidden state makes results depend on call order and complicates serialization across the worker boundary.
- **Server-side engine:** no server exists (ADR 0002).
- **Using `Math.random()` and real dates, and mocking them in tests:** works, but mocks are easy to forget, and reproducing a user's exact Band would be impossible.

## Consequences
- The engine can be tested in isolation at high speed, and results are reproducible from (profile, assumptions, seed, start month).
- Callers must pass in the date and the RNG, which is slightly more ceremony at the boundary.
- The same code runs in the UI and in workers, with no duplication.
- Revisit only if a hard performance limit forces mutation-heavy optimizations. Even then, keep the public API pure.
