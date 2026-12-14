# 0007. Zod schemas are the single source of truth for domain types

- Status: Accepted
- Date: 2026-12-13

## Context
The same domain shapes (FinancialProfile, Node, Flow, Debt, Account, Scenario, Change…) cross several boundaries: forms, IndexedDB, JSON export/import files, Web Worker messages and the engine. Data from IndexedDB and imported backups is untrusted at runtime: it may be from an old version or edited by hand. TypeScript types disappear at runtime, so they can't check this data.

## Decision
- Every domain type is defined once as a Zod schema in `src/schemas/`, and its TypeScript type is `z.infer<typeof Schema>`. No hand-written duplicate interfaces.
- Data is parsed with these schemas at every trust boundary: form submit (React Hook Form + `@hookform/resolvers/zod`), reads from Dexie, JSON import, and worker inputs.
- Schemas encode domain rules where possible: integer `Cents`, integer basis points, non-negative balances.

## Alternatives considered
- **Hand-written interfaces + manual validation:** two definitions that drift apart, and validation is easy to forget.
- **io-ts:** powerful, but functional-programming-heavy syntax and a smaller ecosystem. Harder for a learning developer to read.
- **Valibot:** smaller bundle and similar API, but a younger ecosystem with fewer integrations. Zod's size is acceptable for our app.
- **TypeBox / JSON Schema:** good for API contracts. We have no API, and the developer experience for refinements and transforms is weaker.

## Consequences
- One definition gives both types and runtime checks. Bad or old data fails loudly at the boundary instead of corrupting a simulation.
- Schema changes affect stored data, so they often require a Dexie migration and possibly an ADR.
- Parsing has a small runtime cost. Avoid re-parsing inside hot simulation loops (parse once at the boundary).
- Revisit if bundle size or parse performance becomes a measured problem (Valibot is the natural successor).
