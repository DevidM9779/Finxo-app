# CLAUDE.md

Personal-finance simulator web app (single-page app, no backend). Users model their income, expenses, debts and assets as an interactive Sankey diagram, then simulate how changes play out over decades. Read `docs/product.md` before feature work and use its glossary terms in code and UI. Architecture decisions live in `docs/decisions/`.

## Tech Stack

- **Language:** TypeScript (`strict`, `noUncheckedIndexedAccess`). No `.js` source files.
- **App:** React (function components + hooks) on Vite, single-page app. No service worker or PWA layer (ADR 0003).
- **Routing:** React Router (SPA mode).
- **Styling:** Tailwind CSS + shadcn/ui (Radix primitives), copied into `src/ui/`.
- **State:** Zustand for UI and session state. Persisted data lives in IndexedDB via Dexie (`dexie-react-hooks` for reads).
- **Validation and types:** Zod. Domain types are always `z.infer<>` from `src/schemas/`. Never hand-write a duplicate interface.
- **Forms:** React Hook Form + `@hookform/resolvers/zod`.
- **Charts:** Sankey = `d3-sankey` for layout, rendered as React SVG (we own the interactivity). Time-series = Recharts.
- **Heavy simulation:** Web Workers via Comlink.
- **Tests:** Vitest + Testing Library (unit and component), fast-check (property tests for the engine), Playwright (e2e on mobile viewports).
- **Tooling:** pnpm, ESLint (flat config), Prettier. Node version pinned in `.nvmrc`. Dependency versions are pinned in `package.json`; it is the source of truth.

**Banned:** Redux, MobX, Next.js/SSR, moment/dayjs (use `date-fns` if needed), full `lodash`, axios, CSS-in-JS (styled-components, emotion), other chart libraries (Chart.js, ECharts, Nivo, Highcharts), class components, `any`, `@ts-ignore`, floating-point dollars.

## Commands

Run `pnpm check` before you call any task done. It must pass.

```bash
pnpm dev                 # dev server
pnpm build               # production build
pnpm typecheck           # tsc, no emit
pnpm lint                # eslint, zero warnings allowed
pnpm format              # prettier --write
pnpm test                # vitest run (all unit/component/property tests)
pnpm test src/engine/loans   # run a subset by path
pnpm test:e2e            # playwright (mobile + desktop projects)
pnpm check               # typecheck + lint + test — the gate
```

## Architecture Map

```
src/
  engine/       Pure financial math and simulation. THE CORE. No React, DOM, Dexie, or fetch.
    money.ts      Cents type, rounding, conversions. Only place money primitives are defined.
    loans/        Amortization (mortgage, auto, student), revolving credit-card debt
    growth/       Compounding, contributions, historical-return sampling
    cashflow/     FinancialProfile -> flow graph (nodes/links) for the Sankey
    tax/          US tax estimate: federal brackets + FICA + flat state % (gross -> take-home)
    scenario/     Baseline + user changes -> month-by-month projections and diffs
    __fixtures__/ Golden expected values (verified amortization tables, etc.)
  schemas/      Zod schemas: source of truth for every domain type
  db/           Dexie database, repositories
    migrations/   One file per Dexie schema version
  features/     UI by feature: onboarding/, sankey/, projections/, scenarios/, learn/ (MVP: Tips + Glossary; lessons are Later)
  ui/           Shared presentational components. No domain logic.
  workers/      Comlink worker entry points wrapping engine/ for heavy sims
  lib/          UI helpers (formatting with Intl, hooks)
  content/      Educational lessons (MDX). Later, not MVP.
  data/         Static historical return datasets (JSON) + SOURCES.md, their Zod loaders, and golden tests that need the real data
  app/          Router, providers
tests/e2e/      Playwright specs
docs/           product.md, decisions/ (ADRs)
```

Unit tests sit next to their source as `*.test.ts(x)`. Dependencies flow one way: `features → engine/schemas/db`. `engine/` imports only `schemas/` and itself (ESLint enforces this).

## Domain Rules

- **Money is integer cents** (branded `Cents` type from `engine/money.ts`). Convert to and from dollars only at the UI boundary. Round with one `roundCents()` per money amount per simulated period (ADRs 0018, 0019). Never round anywhere else.
- **Rates are basis points** (integer) in schemas. The engine converts them to decimals internally.
- **Time is monthly periods.** The engine never calls `new Date()` or `Math.random()`: pass in the start month and a seeded RNG. Engine functions are pure and deterministic.
- **Every engine change ships with tests.** For formulas, add a property test (e.g. principal + interest = payment; balance never goes negative) and a golden case that checks results against a known-correct reference.
- **Education, not advice.** Never recommend specific securities or funds. Label every projection as an estimate with its assumptions visible. Show ranges, not single numbers, for market returns. Copy never says "will" or "guaranteed".
- **Projections default to today's dollars** (inflation-adjusted), with nominal as a toggle. Market-return outputs are always percentile Bands, never single values (ADR 0011).
- **Privacy:** user financial data stays on the device (IndexedDB). No network request may carry user data. No analytics or third-party SDKs without approval.
- **Mobile first:** design every screen at 375px wide first. Touch targets are at least 44px.

## Hard Boundaries — ask before modifying

Propose the change and wait for explicit approval before you touch:

- `.github/**` (CI and workflows)
- `package.json`, `pnpm-lock.yaml`: no adding, removing or upgrading dependencies
- Tool config: `tsconfig*.json`, `vite.config.ts`, `vitest.config.ts`, `eslint.config.js`, `playwright.config.ts`, `.nvmrc`
- `src/db/migrations/**`: **never edit an existing migration**. New ones also need approval.
- `src/engine/__fixtures__/**`: if a golden test fails, assume the code is wrong. Ask before changing expected values.
- `src/data/**`: historical datasets and their sources
- `docs/decisions/**` (existing ADRs, including their status lines), `.env*`, this file

Never: delete or skip a test to make the suite pass, add `eslint-disable` or `@ts-expect-error`, or loosen types to silence errors. If you are blocked, stop and explain.

## Workflow

- Use plan mode for any change that touches more than 2 files. Build the engine change and its tests first, then the UI.
- Keep changes scoped to the task. Don't refactor unrelated code in the same change.
- **Architectural Decisions (ADRs):** When a task introduces a new pattern, changes a schema/data flow, or resolves a non-obvious trade-off, draft a short ADR in `docs/decisions/NNNN-title.md` with `Status: Proposed` (15–30 lines: Context, Decision, Alternatives considered, Consequences). Do not write ADRs for routine UI tweaks or bug fixes. Once I approve, the status changes to `Accepted` or `Rejected`. Never rewrite an accepted ADR's content: supersede it with a new ADR and, with approval, set the old one's status to `Superseded by NNNN`.
