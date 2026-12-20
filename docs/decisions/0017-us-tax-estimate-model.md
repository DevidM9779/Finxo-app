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
