# 001. Tasks

Each task is one red → green → refactor cycle, touches about 3 files or fewer and ends with `pnpm check` green.
Order: glossary/ADR → schemas → engine → db → workers → UI → e2e. (This spec has no db, worker, UI or e2e tasks.)

- [x] **T1** [AC-13] Add the Glossary terms and draft ADR 0017
  - Done: `docs/product.md`, `docs/decisions/0017-us-tax-estimate-model.md`
  - Test first: none (docs only).
  - Implement: `docs/product.md`: add **FilingStatus**, **Earner**, **PreTaxDeduction**, **TaxEstimate** and **TaxOverride** to §3 Glossary with the definitions from spec.md (a new "Taxes" group or under "The profile"), and change the §7 "Tax tables" open question to "Resolved by ADR 0017 (2026 tables, yearly update via a new spec)". `docs/decisions/0017-us-tax-estimate-model.md`: the draft text from plan.md "ADR impact", `Status: Proposed`.
  - Done when: both files match spec.md/plan.md, no existing ADR is touched, and `pnpm check` is green.

- [x] **T2** [AC-11, EC-8] Add `BasisPointsSchema`
  - Done: `src/schemas/rates.ts`, `src/schemas/rates.test.ts`
  - Test first: `src/schemas/rates.test.ts`: accepts 0, 620 and 10,000. Rejects −1, 5.5, `'100'`, NaN and 2^53.
  - Implement: `src/schemas/rates.ts`
  - Done when: tests pass, and the schema imports only `zod`.

- [x] **T3** [AC-11, EC-6, EC-7, EC-8, EC-13, EC-14] Add the tax input schemas
  - Done: `src/schemas/tax.ts`, `src/schemas/tax.test.ts`
  - Test first: `src/schemas/tax.test.ts`:
    - `FilingStatusSchema` accepts the 4 values and rejects `'married'` and `'surviving-spouse'`.
    - `EarnerSchema` accepts retirement + cafeteria = gross and rejects retirement + cafeteria = gross + 1 (EC-6).
    - `TaxInputSchema` rejects 0 Earners, 3 Earners, and 2 Earners with `single`, `head-of-household` or `married-filing-separately`, and accepts 2 Earners with `married-filing-jointly` (EC-7).
    - `stateTaxRateBps` accepts 0 and 2,000 and rejects 2,001, −1 and 5.5 (EC-8).
    - Negative, fractional and string amounts are rejected (EC-13).
    - Missing `overrides` parses to `{}`, and an override of 0 is accepted (EC-14).
  - Implement: `src/schemas/tax.ts` (`FilingStatusSchema`, `PreTaxDeductionsSchema`, `EarnerSchema`, `TaxComponentSchema`, `TaxOverridesSchema`, `StateTaxRateBpsSchema`, `TaxInputSchema` and the `z.infer` types)
  - Done when: tests pass, and there are no hand-written interfaces.

- [x] **T4** [AC-12, AC-1] Add `TaxYearTableSchema` and `TaxEstimateSchema`
  - Done: `src/schemas/tax.ts`, `src/schemas/tax.test.ts`
  - Test first: `src/schemas/tax.test.ts`:
    - The table schema rejects descending `upTo`, a `null` `upTo` before the last bracket, a missing FilingStatus key and non-integer bps.
    - It accepts a minimal valid 1-bracket table.
    - `TaxEstimateSchema` accepts a negative `takeHomePay` and rejects `source: 'guess'`.
  - Implement: `src/schemas/tax.ts`
  - Done when: tests pass.

- [x] **T5** [AC-2, AC-12, EC-3] Add the 2026 table constant and the golden fixture. **⚠ needs approval** (`src/engine/__fixtures__/**`)
  - Done: `src/engine/__fixtures__/tax2026.ts` (approved), `src/engine/tax/taxYear2026.ts`, `src/engine/tax/taxYear2026.test.ts`, deleted `src/engine/tax/.gitkeep`
  - Test first: `src/engine/tax/taxYear2026.test.ts`:
    - Golden: `TaxYearTableSchema.parse(taxYear2026)` succeeds, `taxYear` is 2026, and every value equals the plan.md table: standard deductions, all 28 brackets (24 finite `upTo` bounds plus 4 open top brackets) and their rates, SS 620 bps / 18,450,000, Medicare 145 / 90 bps, and thresholds 20,000,000 / 25,000,000 / 12,500,000 / 20,000,000.
    - Property P13: for each FilingStatus (`fc.constantFrom`), `upTo` is strictly ascending, rates are non-decreasing and the last bracket is open.
  - Implement:
    - `src/engine/tax/taxYear2026.ts`, with a source comment on every value.
    - `src/engine/__fixtures__/tax2026.ts`: `federalBracketBases2026` (24 rows) and `taxEstimateCases2026` (G1–G13), exactly as in plan.md, each with its worked arithmetic and its citation (Rev. Proc. 2025-32 §4.01/§4.14; SSA cbb.html; IRC §3101).
    - Delete `src/engine/tax/.gitkeep`.
  - Done when: tests pass, and the fixture values match plan.md exactly.

- [x] **T6** [AC-2, EC-2, EC-3] Compute federal income tax
  - Done: `src/engine/tax/federal.ts`, `src/engine/tax/federal.test.ts`, `src/engine/tax/exactMath.ts`, `src/engine/tax/exactMath.test.ts` (shared `mulExact`/`addExact`; the plan had `mulExact` private to `estimateTaxes.ts`)
  - Test first: `src/engine/tax/federal.test.ts`:
    - Golden: for all 24 `federalBracketBases2026` rows, `annualFederalIncomeTaxCentBps(lowerBound, brackets) === publishedBase × 10_000`.
    - Golden: `annualFederalTaxableIncome` gives 0 for G7 (EC-2) and 23,180,000 for G3. The annual federal amounts for G1, G2, G3, G5, G6 and G11 equal the fixture's annual values × 10,000.
    - Property P3: non-decreasing, 0 at 0, and Δtax ≤ 3,700 × Δincome. Taxable income is never negative.
  - Implement: `src/engine/tax/federal.ts`
  - Done when: tests pass, and the engine lint boundary is clean.

- [x] **T7** [AC-4, AC-5, AC-6, EC-4, EC-5, EC-12] Compute Social Security and Medicare
  - Done: `src/engine/tax/fica.ts`, `src/engine/tax/fica.test.ts` (monthly ×12 wages can't equal 18,450,001 or the $200k/$250k/$125k thresholds exactly, so the EC-4 and EC-5 boundary tests pass tables with reachable limits; the assertions are otherwise as written)
  - Test first: `src/engine/tax/fica.test.ts`:
    - Golden: annual SS/Medicare for G2 (580,320 / 135,720), G3 (1,590,300 / 395,400), G5 (1,143,900 / 592,500) and G6 (1,143,900 / 2,640,000), × 10,000 in cent·bps.
    - Boundaries: SS wages exactly 18,450,000 and 18,450,001 both give 1,143,900 (EC-4). Medicare wages exactly at the threshold have no surtax, and threshold + 100 adds exactly 90 × 100 cent·bps (EC-5).
    - Properties P4 (retirement never changes FICA), P5 (per-Earner cap; two Earners each under the base are uncapped, EC-12) and P6.
  - Implement: `src/engine/tax/fica.ts`
  - Done when: tests pass.

- [x] **T8** [AC-1, AC-3, AC-4, AC-7, AC-9, AC-10, EC-1, EC-2, EC-11, EC-14, EC-15] Compose `estimateTaxes` (state, rounding, Take-home pay)
  - Done: `src/engine/tax/estimateTaxes.ts`, `src/engine/tax/estimateTaxes.test.ts`, `src/engine/tax/federal.ts` (extracted `annualIncomeTaxWages`, shared by federal and state)
  - Test first: `src/engine/tax/estimateTaxes.test.ts`:
    - Golden: G1, G2, G3, G4, G5, G7, G8 (half-cent tie → 4,365), G10, G11 and G13 match the fixture exactly. Every `source` is `'estimate'`, and `taxYear` is 2026.
    - Properties: P1 conservation, P2 rounding within ½ cent, P7 non-negative take-home when there are no overrides and no `retirement`, P9 determinism and no mutation, P10 zero second Earner (EC-11).
  - Implement: `src/engine/tax/estimateTaxes.ts` (including the private `mulExact`)
  - Done when: tests pass, `roundCents` is called exactly once per component, and the engine lint boundary is clean.

- [x] **T9** [AC-8, AC-9, EC-9] Apply TaxOverrides
  - Done: `src/engine/tax/estimateTaxes.ts`, `src/engine/tax/estimateTaxes.test.ts`
  - Test first: `src/engine/tax/estimateTaxes.test.ts`:
    - Golden: G9 and G12 (negative `takeHomePay` −107,650) match the fixture. An override of 0 gives `amount` 0 with `source: 'override'`.
    - Properties: P8 override isolation, and P1 conservation with arbitrary overrides.
  - Implement: `src/engine/tax/estimateTaxes.ts`
  - Done when: tests pass.

- [x] **T10** [EC-10] Handle huge values and safe-range failures
  - Done: `src/engine/tax/estimateTaxes.test.ts` (no production change: the checked arithmetic from T6–T8 already met these tests, so no red phase was observed)
  - Test first: `src/engine/tax/estimateTaxes.test.ts`:
    - Golden: G6 ($100,000/month, top bracket, Additional Medicare, 1,000 bps) matches the fixture.
    - Property P12: gross up to 1,000,000,000 per Earner never throws, and outputs are safe integers.
    - Property P11: components are monotone in gross.
    - An Earner gross of `Number.MAX_SAFE_INTEGER` (valid Cents) throws `RangeError` rather than returning an imprecise value.
  - Implement: `src/engine/tax/estimateTaxes.ts` (`mulExact` coverage)
  - Done when: tests pass, and `pnpm check` is green for the whole spec.

## Traceability

| ID | Tasks |
| --- | --- |
| AC-1 | T4, T8 |
| AC-2 | T5, T6 |
| AC-3 | T8 |
| AC-4 | T7, T8 |
| AC-5 | T7 |
| AC-6 | T7 |
| AC-7 | T8 |
| AC-8 | T9 |
| AC-9 | T8, T9 |
| AC-10 | T8 |
| AC-11 | T2, T3 |
| AC-12 | T4, T5 |
| AC-13 | T1 |
| EC-1 | T8 |
| EC-2 | T6, T8 |
| EC-3 | T5, T6 |
| EC-4 | T7 |
| EC-5 | T7 |
| EC-6 | T3 |
| EC-7 | T3 |
| EC-8 | T2, T3 |
| EC-9 | T9 |
| EC-10 | T10 |
| EC-11 | T8 |
| EC-12 | T7 |
| EC-13 | T3 |
| EC-14 | T3, T8 |
| EC-15 | T8 |
