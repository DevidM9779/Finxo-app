# 0014. Enforce the engine boundary with an ESLint import allowlist

- Status: Accepted
- Date: 2026-12-13

## Context
ADR 0005 says `src/engine/` is pure: it imports only `src/schemas/` and itself, with no React, DOM, Dexie, `fetch`, clock or randomness. A rule that only lives in prose gets broken quietly, especially by AI sessions that start fresh. We need lint to fail on any violation, including imports of files that don't exist yet (the engine is empty at scaffold time).

## Decision
One block in `eslint.config.js` for `src/engine/**`, using only core ESLint rules:
- `no-restricted-imports` as an **allowlist**: a specifier must start with `./`, `@/engine/` or `@/schemas/`, and must not contain a `..` segment. That blocks every npm package (including `zod`: the engine gets types from `@/schemas`), every other layer, and relative escapes.
- **Convention:** inside the engine, imports across folders use the `@/engine/…` alias, never `../`.
- `no-restricted-syntax` bans dynamic `import()`, `new Date()`, `Date()`, `Date.now`, and `Math.random`.
- `no-restricted-globals` bans `window`, `document`, `navigator`, `self`, `globalThis`, `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, the storage APIs, `crypto`, `performance`, `importScripts`, `postMessage`.
- `linterOptions.noInlineConfig` stops anyone from switching these off with an `eslint-disable` comment.

## Alternatives considered
- **eslint-plugin-boundaries / import-x `no-restricted-paths`:** they resolve paths, so `../x` would be allowed. But they need a resolver plugin and more dependencies, and they skip imports that don't resolve, which is the common case while code is being written.
- **A separate `tsconfig` for the engine without the DOM lib:** catches DOM globals at type level, but not npm or layer imports, and it adds project-reference complexity.
- **Code review only:** this is exactly the slip that review misses.

## Consequences
- Violations fail `pnpm lint`, so they fail `pnpm check`, with a message that names the rule.
- Engine code writes `@/engine/money` instead of `../money`, which is slightly more verbose.
- If the engine ever needs a pure npm package (e.g. a math library), it has to be added to the allowlist, and an ADR should say why.
- Revisit if the alias convention causes friction, or if we adopt a boundaries plugin to enforce `features → engine/schemas/db` across all layers.
