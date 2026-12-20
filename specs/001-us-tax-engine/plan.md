# 001. Plan

## Approach

Engine-first, following the walking-skeleton patterns (`engine/money.ts`, `schemas/money.ts`, `schemas/profile.ts`):

1. Docs: Glossary terms and the ADR 0017 draft.
2. Schemas: `BasisPointsSchema`, then the tax input, table and output schemas. Types come from `z.infer`.
3. Data: the 2026 TaxYearTable constant, plus the golden fixture computed by hand from primary sources.
4. Engine: federal brackets, FICA, then the composing `estimateTaxes()` with state tax, rounding, overrides and Take-home pay.

**Precision strategy.** Each component's annual amount is accumulated as an **exact integer of cent·bps** (Cents × basis points; e.g. 6.2% of $1.00 = 100 × 620 = 62,000 cent·bps). The monthly amount is then produced by one division and one rounding: `roundCents(annualCentBps / 120_000)` (10,000 bps × 12 months). Floating-point drift therefore can't move a value across a half-cent boundary, and true ties (G8: 4,364.5) round half away from zero as ADR 0015 requires. Each multiplication goes through a small internal helper that throws `RangeError` when the product isn't a safe integer (EC-10). The cent·bps value is an internal, unexported intermediate (a fractional intermediate inside a Period, as ADR 0004 allows), not a new money primitive.

**Inputs are trusted inside the engine.** `TaxInput` is parsed at the boundary by its schema (ADR 0007). The engine does not re-validate.

## Schemas (src/schemas)

`src/schemas/rates.ts` (new):

- `BasisPointsSchema = z.number().int().nonnegative()` with safe-integer bounds. Error copy: "Rate must be a whole number of basis points (1% = 100)." It is reused later for APRs and returns.

`src/schemas/tax.ts` (new). Imports `@/schemas/money` and `@/schemas/rates` only:

- `FilingStatusSchema = z.enum(['single', 'married-filing-jointly', 'married-filing-separately', 'head-of-household'])`
- `PreTaxDeductionsSchema = z.object({ retirement: NonNegativeCentsSchema, cafeteria: NonNegativeCentsSchema })`, monthly.
- `EarnerSchema = z.object({ grossMonthlyIncome: NonNegativeCentsSchema, preTaxDeductions: PreTaxDeductionsSchema })`, refined so that `retirement + cafeteria ≤ grossMonthlyIncome` (EC-6).
- `TaxComponentSchema = z.enum(['federal', 'socialSecurity', 'medicare', 'state'])`
- `TaxOverridesSchema = z.object({ federal, socialSecurity, medicare, state })`, each `NonNegativeCentsSchema.optional()` (monthly, household-level).
- `StateTaxRateBpsSchema = BasisPointsSchema.max(2000)`
- `TaxInputSchema = z.object({ filingStatus, earners: z.array(EarnerSchema).min(1).max(2), stateTaxRateBps: StateTaxRateBpsSchema, overrides: TaxOverridesSchema.default({}) })` with `superRefine`: 2 Earners only when `filingStatus === 'married-filing-jointly'` (EC-7).
- `TaxYearTableSchema = z.object({ taxYear: z.number().int(), federal: z.record(FilingStatusSchema, z.object({ standardDeduction: NonNegativeCentsSchema, brackets: z.array(z.object({ upTo: NonNegativeCentsSchema.nullable(), rateBps: BasisPointsSchema })).min(1) })), socialSecurity: z.object({ rateBps, wageBase }), medicare: z.object({ rateBps, additionalRateBps, additionalThreshold: z.record(FilingStatusSchema, NonNegativeCentsSchema) }) })`. It is refined so that `upTo` is strictly ascending and only the last bracket has `upTo: null`. `z.record` with an enum key requires every FilingStatus.
- `TaxComponentEstimateSchema = z.object({ amount: CentsSchema, source: z.enum(['estimate', 'override']) })`
- `TaxEstimateSchema = z.object({ taxYear: z.number().int(), components: z.object({ federal, socialSecurity, medicare, state }: TaxComponentEstimateSchema), takeHomePay: CentsSchema })`. `takeHomePay` may be negative (EC-9, EC-15).
- Types: `FilingStatus`, `PreTaxDeductions`, `Earner`, `TaxComponent`, `TaxOverrides`, `TaxInput` (`z.infer`, i.e. the output type with `overrides` defaulted), `TaxYearTable`, `TaxEstimate`.

The FinancialProfile is **unchanged**.

## Engine (src/engine)

All files in `src/engine/tax/`. Imports are limited to `./sibling`, `@/engine/money` and `type` imports from `@/schemas/tax` (ADR 0014).

`taxYear2026.ts`: `export const taxYear2026: TaxYearTable`. Values (Cents / bps), with a comment citing the source on each:

| Item | single | married-filing-jointly | married-filing-separately | head-of-household | Source |
| --- | --- | --- | --- | --- | --- |
| Standard deduction | 1,610,000 | 3,220,000 | 1,610,000 | 2,415,000 | Rev. Proc. 2025-32 §4.14(1) |
| 10% up to | 1,240,000 | 2,480,000 | 1,240,000 | 1,770,000 | §4.01 Tables 3/1/4/2 |
| 12% up to | 5,040,000 | 10,080,000 | 5,040,000 | 6,745,000 | §4.01 |
| 22% up to | 10,570,000 | 21,140,000 | 10,570,000 | 10,570,000 | §4.01 |
| 24% up to | 20,177,500 | 40,355,000 | 20,177,500 | 20,175,000 | §4.01 |
| 32% up to | 25,622,500 | 51,245,000 | 25,622,500 | 25,620,000 | §4.01 |
| 35% up to | 64,060,000 | 76,870,000 | 38,435,000 | 64,060,000 | §4.01 |
| 37% | above | above | above | above | §4.01 |
| Additional Medicare threshold | 20,000,000 | 25,000,000 | 12,500,000 | 20,000,000 | IRC §3101(b)(2) (not inflation-indexed) |

Social Security: `rateBps` 620, `wageBase` 18,450,000 (SSA, 2026 contribution and benefit base). Medicare: `rateBps` 145, `additionalRateBps` 90 (IRC §3101(b)(1)–(2)). `taxYear`: 2026.

`federal.ts`:

- `annualFederalIncomeTaxCentBps(taxableIncome: Cents, brackets: TaxYearTable['federal'][FilingStatus]['brackets']): number`. Σ over brackets of (portion of taxable income in the bracket, in Cents) × `rateBps`. Returns an exact integer of cent·bps. Pure, no rounding.
- `annualFederalTaxableIncome(earners: Earner[], standardDeduction: Cents): Cents` = max(0, Σ 12 × (gross − retirement − cafeteria) − standardDeduction).

`fica.ts`:

- `annualSocialSecurityCentBps(earners: Earner[], table: TaxYearTable['socialSecurity']): number` = Σ per Earner of min(12 × (gross − cafeteria), wageBase) × rateBps.
- `annualMedicareCentBps(earners: Earner[], filingStatus: FilingStatus, table: TaxYearTable['medicare']): number` = W × rateBps + max(0, W − threshold) × additionalRateBps, where W = Σ 12 × (gross − cafeteria).

`estimateTaxes.ts`:

- `estimateTaxes(input: TaxInput, table: TaxYearTable): TaxEstimate`
  - state cent·bps = Σ 12 × (gross − retirement − cafeteria) × `stateTaxRateBps`.
  - For each component: `amount = overrides[c] ?? roundCents(annualCentBps / 120_000)`, `source = overrides[c] === undefined ? 'estimate' : 'override'`. **This is the only `roundCents()` call**, once per component.
  - `takeHomePay = Σ gross − Σ (retirement + cafeteria) − Σ amounts`, via `addCents`/`subtractCents` (exact; throws on overflow).
  - Does not mutate `input` or `table`.
- A private helper, `mulExact(a: number, b: number): number`, throws `RangeError` when `a * b` is not a safe integer. It is used for every cent × bps and × 12 product.

## Persistence (src/db)

Unchanged. No migration.

## Workers

Not needed. One estimate is a few dozen integer operations and runs on the main thread. A later scenario engine may call `estimateTaxes` inside a worker without changes, since it is pure.

## UI (src/features, src/ui)

None in this spec. A later spec wires TaxEstimate into Sankey `tax` Nodes and the Take-home pay `pool`, adds the profile fields (FilingStatus, Earners, state rate, overrides) with a Dexie migration, and writes the copy (see spec.md "Copy and education constraints").

## Files to touch

| Path | New/Modify | Why | Protected? |
| --- | --- | --- | --- |
| `docs/product.md` | Modify | 5 Glossary terms; mark the "Tax tables" open question resolved by ADR 0017 | No |
| `docs/decisions/0017-us-tax-estimate-model.md` | New | ADR draft (Proposed) | New Proposed ADRs are allowed. Existing ADRs are untouched |
| `src/schemas/rates.ts` (+ `.test.ts`) | New | `BasisPointsSchema` | No |
| `src/schemas/tax.ts` (+ `.test.ts`) | New | Tax input, table and output schemas | No |
| `src/engine/__fixtures__/tax2026.ts` | New | Golden bracket bases + cases G1–G13 with worked arithmetic | **Yes**: `src/engine/__fixtures__/**` |
| `src/engine/tax/taxYear2026.ts` (+ `.test.ts`) | New | 2026 TaxYearTable constant | No |
| `src/engine/tax/federal.ts` (+ `.test.ts`) | New | Brackets and taxable income | No |
| `src/engine/tax/fica.ts` (+ `.test.ts`) | New | Social Security and Medicare | No |
| `src/engine/tax/estimateTaxes.ts` (+ `.test.ts`) | New | Composition, state tax, rounding, overrides, Take-home pay | No |
| `src/engine/tax/.gitkeep` | Delete | Folder no longer empty | No |

## Tests

**Property tests (fast-check).** Arbitraries: FilingStatus via `fc.constantFrom`; 1–2 Earners (2 only for MFJ) with gross 0–1,000,000,000 Cents and deductions bounded so retirement + cafeteria ≤ gross; state 0–2,000 bps; optional overrides 0–1,000,000,000.

- P1 Conservation (AC-9): gross = pre-tax + Σ components + take-home, for every input, overrides included.
- P2 Rounding (AC-3): with no overrides, each `amount` differs from exactAnnual/12 by at most ½ cent, and every amount is a safe integer.
- P3 Federal monotone and capped (EC-3): `annualFederalIncomeTaxCentBps` is non-decreasing, is 0 at 0, and Δtax ≤ 3,700 × Δincome.
- P4 Retirement doesn't touch FICA (AC-4): changing only `retirement` leaves `socialSecurity` and `medicare` unchanged.
- P5 Social Security cap per Earner (AC-5, EC-4, EC-12): annual SS = Σ 620 × min(wages, base). A single Earner's SS ≤ 1,143,900 annual.
- P6 Medicare (AC-6, EC-5): Medicare ≥ 145 × W, and Additional Medicare is 0 whenever W ≤ threshold.
- P7 Non-negative take-home (AC-9 scope): with no overrides and `retirement` = 0 for every Earner, `takeHomePay` ≥ 0 (combined top marginal rate 65.55% < 100%).
- P8 Override isolation (AC-8): adding an override for one component changes only that component and `takeHomePay`.
- P9 Determinism and purity (AC-10): two calls give deep-equal results, and inputs deep-equal a `structuredClone` taken before the call.
- P10 MFJ zero second Earner (EC-11): appending a zero Earner gives an identical result.
- P11 Monotone components (EC-10 scope): increasing one Earner's gross never decreases any estimated component.
- P12 Huge values (EC-10): gross up to 1,000,000,000 never throws, and outputs are safe integers.
- P13 Table structure (AC-12): for every FilingStatus, `upTo` is strictly ascending, rates are non-decreasing, and the last bracket is open.

**Golden cases**: `src/engine/__fixtures__/tax2026.ts`. Every row carries its worked arithmetic and source citation (Rev. Proc. 2025-32 §4.01/§4.14; SSA 2026 contribution and benefit base, https://www.ssa.gov/oact/cola/cbb.html; IRC §3101(a)–(b)). Values were verified independently with exact rational arithmetic while writing this spec.

- `federalBracketBases2026`: for each FilingStatus, `(lowerBound Cents, publishedBase Cents)`, 24 rows. `single`: 1,240,000→124,000; 5,040,000→580,000; 10,570,000→1,796,600; 20,177,500→4,102,400; 25,622,500→5,844,800; 64,060,000→19,297,925. `married-filing-jointly`: 2,480,000→248,000; 10,080,000→1,160,000; 21,140,000→3,593,200; 40,355,000→8,204,800; 51,245,000→11,689,600; 76,870,000→20,658,350. `head-of-household`: 1,770,000→177,000; 6,745,000→774,000; 10,570,000→1,615,500; 20,175,000→3,920,700; 25,620,000→5,663,100; 64,060,000→19,117,100. `married-filing-separately`: same as `single` up to 25,622,500→5,844,800, then 38,435,000→10,329,175. The test asserts `annualFederalIncomeTaxCentBps(lowerBound) === publishedBase × 10,000`.
- `taxEstimateCases2026` (monthly Cents. Annual exact values are in Cents):

| ID | Input | federal | socialSecurity | medicare | state | takeHomePay |
| --- | --- | --- | --- | --- | --- | --- |
| G1 | single; 500,000; 500 bps | 41,833 (annual 502,000) | 31,000 | 7,250 | 25,000 | 394,917 |
| G2 | single; 800,000, ret 50,000, caf 20,000; 0 bps | 87,017 (annual 1,044,200) | 48,360 | 11,310 | 0 | 583,313 |
| G3 | MFJ; 1,600,000 + 600,000; 400 bps | 340,233 (annual 4,082,800) | 132,525 | 32,950 | 88,000 | 1,606,292 |
| G4 | HoH; 400,000, caf 30,000; 300 bps | 17,300 | 22,940 | 5,365 | 11,100 | 313,295 |
| G5 | MFS; 2,500,000; 0 bps | 567,785 (annual 6,813,425) | 95,325 | 49,375 | 0 | 1,787,515 |
| G6 | single; 10,000,000; 1,000 bps | 3,283,335 (annual 39,400,025) | 95,325 | 220,000 | 1,000,000 | 5,401,340 |
| G7 | single; 100,000; 0 bps | 0 | 6,200 | 1,450 | 0 | 92,350 |
| G8 | single; 301,000; 0 bps | 17,953 | 18,662 | 4,365 (from 4,364.5) | 0 | 260,020 |
| G9 | G1 + overrides federal 40,000, state 0 | 40,000 (override) | 31,000 | 7,250 | 0 (override) | 421,750 |
| G10 | single; 0; 500 bps | 0 | 0 | 0 | 0 | 0 |
| G11 | MFJ; 1,000,000, ret 100,000; 0 bps | 71,667 (annual 860,000) | 62,000 | 14,500 | 0 | 751,833 |
| G12 | single; 100,000; 0 bps; override federal 200,000 | 200,000 (override) | 6,200 | 1,450 | 0 | −107,650 |
| G13 | single; 100,000, ret 100,000; 0 bps | 0 | 6,200 | 1,450 | 0 | −7,650 |

Sample worked arithmetic (G3): taxable = 12 × 2,200,000 − 3,220,000 = 23,180,000 → 3,593,200 + 24% × (23,180,000 − 21,140,000) = 4,082,800 → /12 = 340,233.33 → 340,233. SS = 6.2% × (18,450,000 + 7,200,000) = 1,590,300 → 132,525. Medicare = 1.45% × 26,400,000 + 0.9% × 1,400,000 = 395,400 → 32,950. State = 4% × 26,400,000 = 1,056,000 → 88,000.

**Component tests / e2e**: none (no UI, and no user journey changes).

## ADR impact

New draft, written by Task 1:

```markdown
# 0017. US tax estimate model: one tax-year table, annualized and spread monthly

- Status: Proposed
- Date: 2026-12-19

## Context
ADR 0013 asks for a simplified US tax estimate (federal brackets + standard deduction, FICA, flat state %) but leaves open which tax year ships, how yearly updates happen (product.md open question), and how annual tax rules map onto monthly Periods (ADR 0004). Pre-tax deductions also differ: traditional 401(k) deferrals reduce income tax but not FICA; Section 125 deductions (payroll HSA, pre-tax premiums) reduce both.

## Decision
- Ship **one tax-year table at a time**, starting with 2026 (IRS Rev. Proc. 2025-32; SSA wage base). It is a typed constant `src/engine/tax/taxYearYYYY.ts`, validated by `TaxYearTableSchema`, with a source citation per value. `taxYear` is exposed as an Assumption.
- **Yearly update policy:** once the IRS publishes the next year's Rev. Proc. (usually October) and SSA the wage base, a new spec adds `taxYear<next>.ts` and its golden fixture, then switches the default. Older tables are deleted, not kept.
- **Annualize and spread:** annual wages = monthly × 12. Annual tax is computed exactly (integer cent·bps), and each component's monthly amount = `roundCents(annual / 12)`, the single rounding point.
- Two PreTaxDeduction kinds: `retirement` (federal and state only) and `cafeteria` (federal, FICA and state). Social Security is capped per Earner. Additional Medicare uses combined wages.
- TaxOverrides replace a component's estimate and are flagged `source: 'override'`. Take-home pay may be negative and is never clamped.

## Alternatives considered
- **Month-by-month withholding** (Social Security stops when the wage base is reached mid-year): realistic for high earners, but monthly Flows would vary through the year and the Sankey would stop being a stable "today" picture.
- **Tables as JSON in `src/data/`:** consistent with datasets, but every yearly update would hit a protected path, and the JSON would need runtime parsing.
- **Keeping several tax years:** enables past-year comparisons nobody asked for and multiplies fixtures.
- **One pre-tax bucket:** simpler, but overstates FICA for HSA users and hides a real difference.

## Consequences
- Every value is traceable to a primary source and checked by golden tests (published bracket bases).
- One yearly maintenance task. Until it runs, estimates use the prior year's table, labeled with its year.
- Projections over decades need a separate decision on indexing brackets (likely held constant in today's dollars).
- Revisit if users need mid-year withholding effects, past tax years, or non-W-2 income.
```

## Approvals needed

- **`src/engine/__fixtures__/tax2026.ts` (new file in a protected path)**: Task T5. The fixture holds the golden expected values in this plan. ADR 0016 (Proposed) lets the guard hook allow creating new fixtures, but CLAUDE.md lists `__fixtures__/**` under Hard Boundaries, so explicit approval is requested before T5 runs. After creation, any change to its expected values needs approval again.
- ADR 0017 is created as `Proposed`. Its acceptance is the project owner's call. No existing ADR is modified.
- No dependency, config, migration or `src/data/` changes.

## Risks and open follow-ups

- **cent·bps intermediate**: a reviewer might read it as a money primitive outside `money.ts`. It stays internal and unexported, as ADR 0004 allows fractional intermediates. If the architecture review disagrees, the fallback is to move a `roundCentsFromBps()` helper into `money.ts`, which needs its own approval since it changes a core module.
- **Tax law changes**: the 2026 values come from Rev. Proc. 2025-32 (which includes OBBBA amendments). If 2026 law changes retroactively, the table and fixture need an approved update.
- **Additional Medicare** is modeled as liability by FilingStatus, not as employer withholding (which uses $200k per employee). For MFJ the stub figure may differ from the estimate, which the override covers.
- **Follow-ups (later specs)**: profile fields and a Dexie migration for FilingStatus, Earners, state rate and overrides; Sankey `tax` Nodes; the Tips copy; bracket indexing in Projections; the yearly 2027 table update, done by a separate spec once the IRS and SSA figures are confirmed.
