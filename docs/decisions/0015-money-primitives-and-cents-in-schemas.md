# 0015. Money primitives: rounding mode, exact dollar parsing, and Cents in schemas

- Status: Accepted
- Date: 2026-12-13

## Context
ADR 0004 makes money integer `Cents`, rounded once per Period, and defined only in `src/engine/money.ts`. It leaves three questions open. Which way do halves round? How do typed dollars become Cents without floating-point dollars? And how do Zod schemas (ADR 0007), the source of every domain type, express `Cents` when the type lives in the engine?

## Decision
- **Rounding:** `roundCents()` rounds half away from zero (2.5 → 3, −2.5 → −3), the convention on loan and bank statements. It returns `0`, never `-0`, and throws on non-finite or unsafe results.
- **Dollars at the UI boundary are strings.** `parseDollars(string): Cents | null` builds cents from the string's digits (at most 2 decimals, optional `$`, `,` grouping and `-`), never `x * 100`. `centsToDollarString(Cents)` is its exact inverse. Display goes through `Intl.NumberFormat` with that string, so floats never appear.
- **Cents in schemas:** `src/schemas/money.ts` defines `CentsSchema = z.custom<Cents>(isCents)`, importing the type and guard from `@/engine/money`. This `schemas → engine/money` import is the only allowed one, and `engine/money.ts` must stay import-free so that no cycle can form.
- **Single profile in Dexie (v1):** the FinancialProfile is stored in `profiles` under the outbound key `'current'`, so the domain schema carries no storage id. Reads are parsed with Zod and throw on invalid data.

## Alternatives considered
- **Banker's rounding (half to even):** less bias over millions of operations, but it differs from typical amortization tables, which we check against.
- **`Math.round(dollars * 100)`:** simple, but it relies on floating-point dollars (banned) and needs care for values like `1.005`.
- **`z.number().int().brand<'Cents'>()` in schemas:** a second, incompatible brand. Money primitives would be defined in two places.
- **An `id` field on FinancialProfile:** needed only if we ever support several profiles. That is not planned for v1.

## Consequences
- Every dollar ↔ Cents conversion is exact and covered by round-trip property tests.
- Schemas depend on one engine module, so changing `engine/money.ts` affects validation.
- Multi-profile support would need a new migration and key scheme.
