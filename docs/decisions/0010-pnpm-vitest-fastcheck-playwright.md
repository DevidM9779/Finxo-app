# 0010. pnpm for packages. Vitest, fast-check and Playwright for testing

- Status: Accepted
- Date: 2026-12-13

## Context
Wrong numbers are Finxo's worst bug, so testing is central: the engine needs fast unit tests, property tests that search for edge cases, and golden comparisons, while the UI needs component tests and end-to-end tests on mobile viewports. We also want reproducible installs and a strict dependency tree.

## Decision
- **pnpm** as the package manager. Versions are pinned in `package.json`, and the lockfile is committed.
- **Vitest** + Testing Library for unit and component tests, colocated as `*.test.ts(x)`.
- **fast-check** for property-based tests of engine invariants (e.g. principal + interest = payment, balances never negative).
- **Playwright** for end-to-end tests with mobile and desktop projects.
- `pnpm check` (typecheck + lint + test) is the gate before any task is done.

## Alternatives considered
- **npm / Yarn:** both work. pnpm's strict `node_modules` stops code from importing packages it never declared, and installs are faster and save disk space. **Bun** is fast but less mature as a toolchain.
- **Jest:** the long-time standard, but it needs extra configuration for ESM and Vite transforms. Vitest reuses the Vite config and has a Jest-compatible API.
- **Example-based tests only:** they miss edge cases (zero balances, 0% APR, final-payment rounding) that property tests find automatically.
- **Cypress:** good developer experience, but Playwright has first-class mobile device emulation, WebKit (Safari engine) coverage, which matters because every iOS browser uses WebKit, and runs in parallel for free.

## Consequences
- One fast toolchain aligned with Vite. Strong confidence in the engine math.
- Property tests take a bit longer to write and need thought about which invariants actually hold.
- WebKit emulation isn't a real iPhone. Touch and Safari-specific behavior still need manual checks on a device.
- Revisit if Vitest or Playwright stop keeping pace with Vite/React releases, or if Bun's tooling clearly matures.
