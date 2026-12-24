# 003. Tasks

Each task is one red → green → refactor cycle, touches about 3 files or fewer and ends with `pnpm check` green.
Order: glossary/ADR → schemas → data → engine. This spec has no db, worker, UI or e2e tasks.

Golden IDs refer to `src/engine/__fixtures__/growth.ts` (created in T7). Its reference is the Python script in plan.md Appendix B, plus the closed forms listed in plan.md "Tests".

- [x] **T1** [AC-20] Add the Glossary terms, resolve the licensing question and draft ADR 0019
  - Test first: none (docs only).
  - Implement:
    - `docs/product.md` §3: add AccountType, ContributionGrowth, HistoricalReturns, MarketPath and GrowthProjection, and give EmployerMatch its own entry, exactly as in spec.md.
    - `docs/product.md` §7: strike through "Return dataset licensing" and mark it resolved by ADR 0019, in the style of the "Tax tables" entry.
    - `docs/decisions/0019-growth-simulation-model.md`: the draft text from plan.md "ADR impact".
  - Done when: both files match spec.md and plan.md, no existing ADR is touched, and `pnpm check` is green.
  - Done: `docs/product.md`, `docs/decisions/0019-growth-simulation-model.md` (after review, the ADR also covers the rounding rule, the RNG and code in `src/data/`, beyond the plan.md draft)

- [x] **T2** [AC-18, EC-12] Add the HistoricalReturns schema
  - Test first: `src/schemas/returns.test.ts`:
    - accepts 20 consecutive years with the base CPI for the year before;
    - rejects 19 years, a gap, a duplicate year, a wrong `baseCpi.year`, `cpiThousandths` 0, a return of −10,000 and a fractional return;
    - accepts a return of −9,999.
  - Implement: `src/schemas/returns.ts`
  - Done when: tests pass, and `BasisPointsSchema` is unchanged.
  - Done: `src/schemas/returns.ts`, `src/schemas/returns.test.ts`

- [x] **T3** [AC-19, EC-5, EC-14] Add the Account, allocation and EmployerMatch schemas
  - Test first: `src/schemas/account.test.ts`:
    - all 7 AccountTypes parse, and `'pension'` is rejected;
    - allocations summing to 9,999 and 10,001 are rejected, and 10,000 is accepted;
    - 0 and 4 tiers are rejected; `payShareBps` summing to 10,001 is rejected; `matchRateBps` accepts 20,000 and rejects 0 and 20,001;
    - an `employerMatch` is accepted on `401k` and `roth-401k`, and rejected on the other 5 with path `['employerMatch']`;
    - negative and fractional balances and contributions are rejected.
  - Implement: `src/schemas/account.ts`
  - Done when: tests pass, and there are no hand-written interfaces.
  - Done: `src/schemas/account.ts`, `src/schemas/account.test.ts`

- [x] **T4** [AC-14, AC-19, EC-5, EC-14] Add the Band, growth input and GrowthProjection schemas
  - Test first: `src/schemas/growth.test.ts`:
    - `BandSchema` rejects p10 > p50 and p50 > p90, and accepts three equal values;
    - `assumptions: {}` parses as inflation 300, 1,000 runs, 5-year blocks, with `contributionGrowthBps` missing;
    - the limits in AC-19 are accepted, and one step beyond each is rejected (runs 99 and 10,001; `blockYears` 0 and 21; rates 2,001; seed −1 and 4,294,967,296; 0 and 21 Accounts);
    - an `employerMatch` without `grossMonthlyPay` is rejected; a contribution above pay is accepted.
  - Implement: `src/schemas/growth.ts`
  - Done when: tests pass.
  - Done: `src/schemas/growth.ts`, `src/schemas/growth.test.ts`

- [x] **T5** [AC-3, EC-13] Add the dataset and its provenance. **⚠ needs approval** (`src/data/**`)
  - Before approval: the user opens the BLS copyright page (plan.md "Risks").
  - Test first: none for this task. T6 tests the content.
  - Implement: `src/data/historicalReturns.json` (Appendix A, unchanged), `src/data/SOURCES.md` (plan.md "Data"). Delete `src/data/.gitkeep`.
  - Done when: the JSON equals Appendix A, SOURCES.md has every item in AC-3, and `pnpm check` is green.
  - Done: `src/data/historicalReturns.json`, `src/data/SOURCES.md`, `src/data/.gitkeep` (deleted) (approved; the user checked the BLS copyright page on 2026-12-23)

- [x] **T6** [AC-1, AC-2, EC-12, EC-13] Add the dataset loader. **⚠ needs approval** (`src/data/**`)
  - Test first: `src/data/historicalReturns.test.ts`:
    - 98 years, 1928–2025, base CPI 17,300, and the AC-1 spot checks;
    - compounded growth of $100 is within 0.1% of the published values in AC-2;
    - average inflation is between 3.0% and 3.1% a year;
    - bonds in 2025 are 780 bps, not 829 (EC-13).
  - Implement: `src/data/historicalReturns.ts`
  - Done when: tests pass, and the export is typed `HistoricalReturns`.
  - Done: `src/data/historicalReturns.ts`, `src/data/historicalReturns.test.ts` (approved)

- [x] **T7** [AC-4, AC-5, AC-7–AC-10, AC-13, AC-17, EC-1, EC-7] Add the golden fixture. **⚠ needs approval** (`src/engine/__fixtures__/**`)
  - Test first: `src/engine/growth/fixture.test.ts`: IDs G1–G11 are unique; every input parses with `GrowthSimulationInputSchema`; every synthetic dataset parses with `HistoricalReturnsSchema`; every expected Band parses with `BandSchema`.
  - Implement: `src/engine/__fixtures__/growth.ts` with the inputs and the golden values from plan.md. The header holds the sources, the Appendix B script, the units and the rounding rules. Delete `src/engine/growth/.gitkeep`.
  - Done when: tests pass, and G9 and G10 are marked as needing the bundled dataset.
  - Done: `src/engine/__fixtures__/growth.ts` (approved by the user at review), `src/engine/growth/fixture.test.ts`, `src/engine/growth/.gitkeep` (deleted)

- [x] **T8** [AC-15, AC-18] Add the seeded RNG
  - Test first: `src/engine/growth/rng.test.ts`:
    - Golden: seed 1 gives the three values in AC-15 (reference: Appendix B, also checked in Node).
    - Property: values are in [0, 1), and equal seeds give equal sequences. Seeds 0 and 4,294,967,295 work.
  - Implement: `src/engine/growth/rng.ts`
  - Done when: tests pass.
  - Done: `src/engine/growth/rng.ts`, `src/engine/growth/rng.test.ts`

- [x] **T9** [AC-6, AC-8, AC-13] Add `twelfthRoot` and `growthIndex`
  - Test first: `src/engine/growth/growthIndex.test.ts`:
    - Golden: `twelfthRoot(1)` is 1. `growthIndex(300, 12)` is 1.03, and `growthIndex(300, 360)` is within 10⁻¹² of 1.03³⁰ = 2.427262471… (reference: closed form).
    - Property: the `twelfthRoot` and `growthIndex` properties in plan.md.
  - Implement: `src/engine/growth/growthIndex.ts`
  - Done when: tests pass, with no `Math.pow`, `**` or `Math.cbrt` in the file.
  - Done: `src/engine/growth/growthIndex.ts`, `src/engine/growth/growthIndex.test.ts`

- [x] **T10** [AC-16, EC-2, EC-9, EC-10] Sample MarketPaths
  - Test first: `src/engine/growth/marketPath.test.ts`:
    - Golden: the G8 and G9 year indexes listed in plan.md (reference: Appendix B).
    - An RNG stub returning 0.995 with 98 years starts at index 97, followed by 0, 1, 2, 3 (EC-9).
    - Property: always 50 indexes in range, consecutive within a block, for `blockYears` 1–20 (EC-10).
  - Implement: `src/engine/growth/marketPath.ts`
  - Done when: tests pass.
  - Done: `src/engine/growth/marketPath.ts`, `src/engine/growth/marketPath.test.ts`

- [x] **T11** [AC-6, EC-8] Compute the monthly growth factor
  - Test first: `src/engine/growth/monthlyGrowthFactor.test.ts`:
    - Golden: 6% stocks, flat CPI, inflation 0 → 1.06^(1/12) = 1.00486755… (reference: closed form, G1).
    - A nominal return equal to that year's CPI change, with inflation 0 → 1 (within 10⁻¹⁵).
    - Property: positive, and between the best and worst single asset class, including −9,000 bps years.
  - Implement: `src/engine/growth/monthlyGrowthFactor.ts`
  - Done when: tests pass.
  - Done: `src/engine/growth/monthlyGrowthFactor.ts`, `src/engine/growth/monthlyGrowthFactor.test.ts`

- [x] **T12** [AC-9, AC-10, AC-11, EC-3, EC-4, EC-6] Compute the EmployerMatch
  - Test first: `src/engine/growth/employerMatch.test.ts`:
    - Golden: every value in AC-9 and AC-10 (reference: by hand, G4 and G5).
    - Contribution 0 or pay 0 → 0. The half-cent case in EC-6 → 1.
    - Property: the `employerMatch` properties in plan.md.
  - Implement: `src/engine/growth/employerMatch.ts`
  - Done when: tests pass, and the only rounding is one `roundCents()`.
  - Done: `src/engine/growth/employerMatch.ts`, `src/engine/growth/employerMatch.test.ts`, `specs/003-growth-engine/plan.md` (pay property corrected, approved)

- [x] **T13** [AC-4–AC-6, AC-8–AC-14, AC-17, EC-1–EC-4, EC-10, EC-11] Simulate growth on synthetic data
  - Test first:
    - `src/engine/growth/percentile.test.ts`: for 1–1,000, the Band is 100 / 500 / 900. For 1–101, it is 11 / 51 / 91. Property: the `nearestRankBand` properties in plan.md.
    - `src/engine/growth/simulateGrowth.test.ts`: Golden G1–G8, both views, at every sampled Period. An empty Account on a synthetic dataset gives 0 / 0 / 0. Horizon 1 gives one row.
  - Implement: `src/engine/growth/percentile.ts`, `src/engine/growth/simulateGrowth.ts`
  - Done when: tests pass to the cent, and the operation order matches plan.md.
  - Done: `src/engine/growth/percentile.ts`, `src/engine/growth/percentile.test.ts`, `src/engine/growth/simulateGrowth.ts`, `src/engine/growth/simulateGrowth.test.ts`

- [x] **T14** [AC-7, AC-12, EC-1, EC-2, EC-7] Check growth on the bundled dataset. **⚠ needs approval** (`src/data/**`)
  - Test first: `src/data/growthOnHistory.test.ts`: Golden G9, G10 and G11, both views. In G9, the sum of the Accounts' p10 (129,702,705) differs from the total's p10 (133,663,682).
  - Implement: nothing new is expected. If a value differs, assume the engine is wrong and fix it there.
  - Done when: tests pass to the cent.
  - Done: `src/data/growthOnHistory.test.ts` (approved; no engine fix was needed)

- [x] **T15** [AC-14–AC-16, AC-18, EC-7, EC-8, EC-11] Prove the invariants
  - Test first: `src/engine/growth/simulateGrowth.test.ts`, properties:
    - AC-14 for random inputs, and every result parses with `GrowthProjectionSchema`;
    - equal inputs give deep-equal results, and deep-frozen inputs work (AC-15);
    - a shorter Horizon is a prefix; adding an Account leaves the others unchanged; a higher contribution never lowers a percentile (AC-16);
    - balances are never negative with −9,000 bps years; both views are equal at 0 inflation;
    - a balance near 2⁵³ − 1 with positive returns throws a `RangeError`.
  - Implement: only fixes in `src/engine/growth/simulateGrowth.ts`, if a property fails.
  - Done when: tests pass, `pnpm lint` reports no engine boundary violation, and `pnpm check` is green.
  - Done: `src/engine/growth/simulateGrowth.test.ts` (no engine fix was needed)
