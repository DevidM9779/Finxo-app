# 001. US tax estimate engine (tax year 2026)

- Status: Approved
- Date: 2026-12-19
- Product area: Today's Sankey (US tax estimate) · MVP
- OnboardingPath: both

## What

A pure engine module, `src/engine/tax/`, that turns a household's monthly gross pay and PreTaxDeductions into a **TaxEstimate**: estimated monthly federal income tax, Social Security, Medicare and state tax, plus the resulting Take-home pay, all in Cents. It implements ADR 0013 with the **2026** federal tables (IRS Rev. Proc. 2025-32), 2026 FICA parameters (SSA wage base $184,500; IRC §3101 rates), and a flat state rate in bps entered by the user. Any component can be replaced by a TaxOverride.

This spec covers the engine and its Zod schemas only. It adds no UI, no Sankey wiring, no FinancialProfile fields and no persistence.

## Why

- Journey 2 ("See today") needs the Sankey to start at gross pay and branch through taxes and pre-tax savings into Take-home pay (ADR 0013). Beginners rarely know their tax amounts, so a quick-start estimate is needed (principle 6, _Value before effort_).
- The core lesson is that pre-tax savings cost less take-home pay than their face value, and that a traditional 401(k) and a payroll HSA are taxed differently (FICA). The engine has to model that difference correctly before any UI can teach it (principle 1, _Show, don't lecture_).
- Wrong numbers teach wrong lessons (ADR 0005). Every figure must be checkable against the primary sources: the IRS bracket tables and SSA/IRC FICA parameters.
- The result is an estimate with visible assumptions, never tax preparation (principle 4, ADR 0009, product.md §6).

## Glossary

- Uses: Cents, Basis points (bps), Period, FinancialProfile, Node (`tax`, `pool`, `income`), Flow, Take-home pay, Assumptions, Tip, GlossaryTerm.
- New terms (added to product.md by Task 1):
  - **FilingStatus**: the federal filing status the tax estimate uses: `single`, `married-filing-jointly`, `married-filing-separately` or `head-of-household`. A surviving spouse uses `married-filing-jointly`.
  - **Earner**: one person in the household who earns wages, with their monthly gross pay and PreTaxDeductions. `married-filing-jointly` has one or two Earners. Every other FilingStatus has exactly one.
  - **PreTaxDeduction**: money taken out of an Earner's gross pay before income tax. It comes in two kinds: `retirement` (traditional 401(k)/403(b) deferrals; lowers federal and state income tax but not FICA) and `cafeteria` (Section 125: payroll HSA contributions and pre-tax benefit premiums; lowers federal income tax, FICA and state tax).
  - **TaxEstimate**: the engine's estimated monthly taxes for one tax year: federal income tax, Social Security, Medicare and state tax, each marked as an estimate or a TaxOverride, plus the resulting Take-home pay.
  - **TaxOverride**: a monthly amount the user enters for one tax component (for example from a pay stub). It replaces that component's estimate.

## Scope

### In scope

- `src/schemas/rates.ts`: `BasisPointsSchema` (non-negative integer bps).
- `src/schemas/tax.ts`: FilingStatus, PreTaxDeductions, Earner, TaxOverrides, TaxInput, TaxYearTable and TaxEstimate schemas. Types come from `z.infer`.
- `src/engine/tax/taxYear2026.ts`: the 2026 TaxYearTable constant, with a source citation on every value. It exports `taxYear: 2026` so a later UI can show it as an Assumption.
- Federal income tax for all 4 FilingStatuses: standard deduction only, 7 brackets.
- Social Security: 6.2% up to the $184,500 wage base, applied **per Earner**.
- Medicare: 1.45% on all Medicare wages, plus the 0.9% Additional Medicare tax on **combined** Medicare wages above $200,000 (`single`, `head-of-household`), $250,000 (`married-filing-jointly`) or $125,000 (`married-filing-separately`). Medicare is reported as one component.
- State tax: a flat `stateTaxRateBps` (0–2,000) applied to gross − all PreTaxDeductions, with no state deduction.
- Annualize-and-spread: annual = monthly × 12. Annual tax is computed exactly, then each component's monthly amount = `roundCents(annual / 12)`, the only rounding point.
- Household-level monthly TaxOverrides per component (`federal`, `socialSecurity`, `medicare`, `state`).
- `takeHomePay` = Σ gross − Σ PreTaxDeductions − Σ the 4 components, exact. It may be negative.
- Golden fixture `src/engine/__fixtures__/tax2026.ts`. Property tests with fast-check.
- Docs: Glossary terms and the resolved "Tax tables" open question in product.md, plus draft ADR 0017 (Proposed).

### Out of scope

- Any UI, Sankey Nodes or Flows, Tips copy, FinancialProfile changes, Dexie changes or migrations, and workers.
- Tax credits (Child Tax Credit, EITC, …), itemized deductions, AMT, NIIT, capital gains and other non-wage income, local or city taxes, and self-employment tax. All income is treated as W-2 wages.
- The 65+ and blind additional standard deductions, and the OBBBA senior deduction (documented limitation; revisit when projections reach retirement).
- Contribution limits for 401(k)/HSA. They are not enforced here and belong to the Accounts spec.
- Federal marginal and effective rate outputs, and an Assumptions echo in the output.
- Tax years other than 2026, and indexing brackets over future years in Projections (follow-up for the scenario engine).
- Month-by-month withholding behavior (for example, Social Security stopping mid-year once the wage base is reached).

## Acceptance criteria

All amounts are Cents per month unless marked annual. "The 2026 table" means `taxYear2026`. Golden IDs (G1–G13) refer to rows in `src/engine/__fixtures__/tax2026.ts`.

- **AC-1** (G1): Given `single`, one Earner with `grossMonthlyIncome` 500,000, no PreTaxDeductions, `stateTaxRateBps` 500 and no TaxOverrides, when `estimateTaxes(input, taxYear2026)` runs, then `federal` = 41,833, `socialSecurity` = 31,000, `medicare` = 7,250 and `state` = 25,000, all with `source: 'estimate'`, `takeHomePay` = 394,917 and `taxYear` = 2026.
- **AC-2**: Given each FilingStatus, when federal tax is computed, then it uses that status's Rev. Proc. 2025-32 §4.01 brackets and §4.14 standard deduction: annual federal tax at every bracket's lower bound equals the published "$A plus" base (24 bases, e.g. `single` at taxable $640,600 → $192,979.25, `married-filing-jointly` at $768,700 → $206,583.50). Golden monthly results: `head-of-household` G4 (`federal` 17,300), `married-filing-separately` G5 (`federal` 567,785) and `married-filing-jointly` G11 (`federal` 71,667).
- **AC-3** (G8): Given any input, when monthly components are produced, then each equals `roundCents(exactAnnual / 12)`, rounded once and half away from zero (ADR 0015), with no other rounding (no IRS whole-dollar rounding). For G8 (`single`, 301,000 gross), Medicare is exactly 4,364.5 before rounding → 4,365.
- **AC-4** (G2): Given `retirement` and `cafeteria` PreTaxDeductions, then federal taxable wages = gross − retirement − cafeteria, Social Security and Medicare wages = gross − cafeteria, and state wages = gross − retirement − cafeteria. For G2 (`single`, 800,000 gross, 50,000 retirement, 20,000 cafeteria, 0 bps): `federal` 87,017, `socialSecurity` 48,360, `medicare` 11,310, `state` 0, `takeHomePay` 583,313. Changing only `retirement` never changes `socialSecurity` or `medicare`.
- **AC-5** (G3): Given Earners, then annual Social Security = Σ per Earner of 620 bps × min(annual SS wages, 18,450,000). For G3 (`married-filing-jointly`, Earners at 1,600,000 and 600,000, 400 bps): `socialSecurity` 132,525 (the first Earner is capped at the wage base; the second is not).
- **AC-6**: Given combined annual Medicare wages W, then annual Medicare = 145 bps × W + 90 bps × max(0, W − threshold[FilingStatus]), with thresholds 20,000,000 (`single`, `head-of-household`), 25,000,000 (`married-filing-jointly`) and 12,500,000 (`married-filing-separately`). Golden: G3 `medicare` 32,950, G5 49,375, G6 220,000.
- **AC-7**: Given `stateTaxRateBps` r, then annual state tax = r × annual (gross − retirement − cafeteria) / 10,000, with no deduction. Golden: G1 `state` 25,000, G3 88,000, G4 11,100, G6 1,000,000.
- **AC-8** (G9): Given a TaxOverride for a component, then that component's `amount` equals the override exactly with `source: 'override'`, and every other component equals its value without the override. For G9 (G1 inputs with overrides `federal` 40,000 and `state` 0): `federal` 40,000 (override), `state` 0 (override), `socialSecurity` 31,000, `medicare` 7,250 (estimates), `takeHomePay` 421,750.
- **AC-9**: Given any valid input (with or without overrides), then Σ `grossMonthlyIncome` = Σ PreTaxDeductions + `federal` + `socialSecurity` + `medicare` + `state` + `takeHomePay`, exactly, in Cents.
- **AC-10**: Given the same input twice, `estimateTaxes` returns deep-equal results and does not mutate its arguments. `src/engine/tax/` passes the engine ESLint boundary (no clock, randomness or non-engine imports).
- **AC-11**: `TaxInputSchema` accepts exactly: a FilingStatus from the 4 values; 1 Earner, or 1–2 only for `married-filing-jointly`; every amount a non-negative Cents; per Earner, retirement + cafeteria ≤ `grossMonthlyIncome`; `stateTaxRateBps` an integer 0–2,000; `overrides` optional with each key an optional non-negative Cents. A missing `overrides` parses as `{}`.
- **AC-12**: `taxYear2026` parses with `TaxYearTableSchema`, has `taxYear` 2026, holds every bracket, standard deduction, rate, wage base and threshold listed in plan.md (Cents and bps), and cites its source next to each value.
- **AC-13**: product.md's Glossary contains the 5 new terms exactly as defined above, its "Tax tables" open question is marked resolved by ADR 0017, and `docs/decisions/0017-us-tax-estimate-model.md` exists with `Status: Proposed`.

## Edge cases

- **EC-1** (G10): Gross 0 for every Earner → all components 0, `takeHomePay` 0.
- **EC-2** (G7): Federal taxable wages at or below the standard deduction (`single` with 100,000/month) → `federal` 0, while Social Security (6,200) and Medicare (1,450) still apply. `takeHomePay` 92,350.
- **EC-3**: Taxable income exactly at a bracket threshold → tax equals the published base, with no jump. The tax function is continuous and its marginal rate never exceeds 3,700 bps.
- **EC-4**: Annual SS wages exactly at, or above, 18,450,000 for one Earner → that Earner's annual Social Security is exactly 1,143,900 (monthly share 95,325 for a single Earner).
- **EC-5**: Combined Medicare wages exactly at the threshold → no Additional Medicare. Above the threshold → 90 bps applies only to the excess.
- **EC-6**: An Earner's retirement + cafeteria > `grossMonthlyIncome` → `TaxInputSchema` rejects the input. Equal to gross → accepted.
- **EC-7**: Zero Earners, more than 2 Earners, or 2 Earners with any FilingStatus other than `married-filing-jointly` → rejected.
- **EC-8**: `stateTaxRateBps` 0 → `state` 0. 2,000 → accepted. 2,001, −1 or 5.5 → rejected.
- **EC-9** (G12): TaxOverride of 0 → that component is 0 with `source: 'override'`. Overrides larger than the pay left after PreTaxDeductions are applied as given, and `takeHomePay` goes negative (G12: `single`, 100,000 gross, `federal` override 200,000 → `takeHomePay` −107,650). No clamping.
- **EC-10**: Huge values: any Earner gross up to 1,000,000,000 (= $10M) per month computes without error, and every output is a safe integer. If an intermediate value would leave the safe-integer range, the engine throws a `RangeError` (money.ts behavior) and never loses precision silently.
- **EC-11**: `married-filing-jointly` with a second Earner whose gross and deductions are all 0 → result identical to the same input with only the first Earner.
- **EC-12**: Two Earners each below the SS wage base but above it combined → no cap is applied (the cap is per Earner).
- **EC-13**: Negative, fractional or non-numeric amounts anywhere in `TaxInput` → rejected.
- **EC-14**: `overrides` omitted or `{}` → every component has `source: 'estimate'`.
- **EC-15** (G13): A retirement deferral close to gross, with no overrides → FICA still applies to the deferred wages, so `takeHomePay` can be negative (G13: `single`, 100,000 gross, 100,000 retirement → `socialSecurity` 6,200, `medicare` 1,450, `takeHomePay` −7,650). No clamping.

## Copy and education constraints

This spec ships no UI copy. Constraints for the later UI spec that consumes this engine:

- Every tax Node and amount is labeled an **estimate** ("Estimated federal income tax"), never "your tax" or "you will owe".
- The Assumptions shown next to the estimate: tax year (`taxYear2026.taxYear`), FilingStatus, the standard deduction used, the state rate, "W-2 wages only; no credits or itemized deductions", and the overridden components.
- An overridden component is visibly marked as "from your pay stub" rather than estimated (`source: 'override'`).
- Candidate Tip: "A traditional 401(k) lowers your income tax but not Social Security or Medicare; a payroll HSA lowers both." Candidate GlossaryTerms: FICA, standard deduction, tax bracket, marginal rate, filing status, pre-tax.
- No "will" or "guaranteed", and no tax-optimization advice (product.md §6).
- Code comments and test names in this spec use the Glossary terms exactly.

## Decisions log

- Q: Which filing statuses? → A: All 4; a surviving spouse uses `married-filing-jointly`. (user)
- Q: How do annual taxes map onto monthly Periods? → A: Annualize monthly × 12, compute annual, spread /12. (user)
- Q: How do pre-tax deductions affect each tax? → A: Two kinds: `retirement` (federal and state only) and `cafeteria` (federal, FICA and state). (user)
- Q: How is the SS wage base applied for joint filers? → A: Per Earner, with 1–2 Earners. Additional Medicare uses combined wages. (user)
- Q: What base does the state % apply to? → A: Gross − all PreTaxDeductions, no deduction. (user)
- Q: Which components? → A: 4: federal, Social Security, Medicare (including Additional Medicare), state. (user)
- Q: Override format? → A: Monthly Cents, household-level, per component; replaces the estimate; `source` flag. (user)
- Q: Extra outputs? → A: `takeHomePay` only. No marginal or effective rates, no Assumptions echo. (user)
- Q: Where do the tables live? → A: An engine TS constant `src/engine/tax/taxYear2026.ts`, typed by `TaxYearTableSchema`. (user)
- Q: Golden reference? → A: Hand calculations from primary sources (Rev. Proc. 2025-32 §4.01/§4.14, SSA 2026 wage base, IRC §3101(a)/(b)) with worked arithmetic in the fixture. (user)
- Q: Rounding point? → A: Once per component, `roundCents(exactAnnual / 12)`. Take-home is exact integer arithmetic. (user)
- Q: Overrides larger than pay? → A: Allowed; `takeHomePay` may be negative. Pre-tax > gross is rejected by the schema. (user)
- Q: Retirement deferral close to gross (FICA still due)? → A: Allowed; `takeHomePay` may be negative. (user)
- Q: Age-based deductions? → A: Exclude 65+/blind and the OBBBA senior deduction. (user)
- Q: State rate range? → A: 0–2,000 bps. (user)
- Q: Documentation? → A: ADR 0017 (Proposed) with a yearly update policy. product.md open question marked resolved. (user)
- Q: Glossary naming? → A: FilingStatus, Earner, PreTaxDeduction (`retirement` | `cafeteria`), TaxEstimate, TaxOverride. (user)
- Inferred from the answers above and confirmed by the user in the scope summary: MFJ 1–2 Earners and others exactly 1; Additional Medicare base = combined (gross − cafeteria); all income treated as W-2 wages; contribution limits not enforced; values leaving the safe range throw `RangeError`, with tests up to $10M/month; the table exports `taxYear` for the Assumptions UI; FinancialProfile and Dexie unchanged. (user)
