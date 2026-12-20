/**
 * Golden expected values for the 2026 US tax estimate (spec 001, ADR 0013, ADR 0017).
 *
 * Every value here was computed by hand from primary sources and re-verified with exact
 * rational arithmetic. If a test against this file fails, assume the code is wrong.
 * Changing an expected value needs explicit approval (CLAUDE.md, protected path).
 *
 * Sources:
 * - IRS Rev. Proc. 2025-32, §4.01 Tables 1–4 (2026 tax rate schedules) and §4.14(1)
 *   (2026 standard deduction): https://www.irs.gov/pub/irs-drop/rp-25-32.pdf
 * - SSA 2026 contribution and benefit base, $184,500: https://www.ssa.gov/oact/cola/cbb.html
 * - IRC §3101(a) (Social Security 6.2%), §3101(b)(1) (Medicare 1.45%),
 *   §3101(b)(2) (Additional Medicare 0.9% over $200,000 / $250,000 joint / $125,000 separate).
 *
 * Units: amounts are Cents (monthly unless named `annual`), rates are bps.
 * Inputs are raw (unparsed) and must go through `TaxInputSchema` in tests.
 */

/**
 * The published "$A plus R% of the excess over X" base for every bracket above the first.
 * The annual federal tax at taxable income `lowerBound` must equal `publishedBase` exactly.
 */
export const federalBracketBases2026 = [
  // Rev. Proc. 2025-32 §4.01 Table 3: unmarried individuals.
  { filingStatus: 'single', lowerBound: 1_240_000, publishedBase: 124_000 }, // over $12,400: $1,240
  { filingStatus: 'single', lowerBound: 5_040_000, publishedBase: 580_000 }, // over $50,400: $5,800
  { filingStatus: 'single', lowerBound: 10_570_000, publishedBase: 1_796_600 }, // over $105,700: $17,966
  { filingStatus: 'single', lowerBound: 20_177_500, publishedBase: 4_102_400 }, // over $201,775: $41,024
  { filingStatus: 'single', lowerBound: 25_622_500, publishedBase: 5_844_800 }, // over $256,225: $58,448
  { filingStatus: 'single', lowerBound: 64_060_000, publishedBase: 19_297_925 }, // over $640,600: $192,979.25
  // §4.01 Table 1: married individuals filing joint returns and surviving spouses.
  { filingStatus: 'married-filing-jointly', lowerBound: 2_480_000, publishedBase: 248_000 }, // over $24,800: $2,480
  { filingStatus: 'married-filing-jointly', lowerBound: 10_080_000, publishedBase: 1_160_000 }, // over $100,800: $11,600
  { filingStatus: 'married-filing-jointly', lowerBound: 21_140_000, publishedBase: 3_593_200 }, // over $211,400: $35,932
  { filingStatus: 'married-filing-jointly', lowerBound: 40_355_000, publishedBase: 8_204_800 }, // over $403,550: $82,048
  { filingStatus: 'married-filing-jointly', lowerBound: 51_245_000, publishedBase: 11_689_600 }, // over $512,450: $116,896
  { filingStatus: 'married-filing-jointly', lowerBound: 76_870_000, publishedBase: 20_658_350 }, // over $768,700: $206,583.50
  // §4.01 Table 2: heads of households.
  { filingStatus: 'head-of-household', lowerBound: 1_770_000, publishedBase: 177_000 }, // over $17,700: $1,770
  { filingStatus: 'head-of-household', lowerBound: 6_745_000, publishedBase: 774_000 }, // over $67,450: $7,740
  { filingStatus: 'head-of-household', lowerBound: 10_570_000, publishedBase: 1_615_500 }, // over $105,700: $16,155
  { filingStatus: 'head-of-household', lowerBound: 20_175_000, publishedBase: 3_920_700 }, // over $201,750: $39,207
  { filingStatus: 'head-of-household', lowerBound: 25_620_000, publishedBase: 5_663_100 }, // over $256,200: $56,631
  { filingStatus: 'head-of-household', lowerBound: 64_060_000, publishedBase: 19_117_100 }, // over $640,600: $191,171
  // §4.01 Table 4: married individuals filing separate returns.
  { filingStatus: 'married-filing-separately', lowerBound: 1_240_000, publishedBase: 124_000 }, // over $12,400: $1,240
  { filingStatus: 'married-filing-separately', lowerBound: 5_040_000, publishedBase: 580_000 }, // over $50,400: $5,800
  { filingStatus: 'married-filing-separately', lowerBound: 10_570_000, publishedBase: 1_796_600 }, // over $105,700: $17,966
  { filingStatus: 'married-filing-separately', lowerBound: 20_177_500, publishedBase: 4_102_400 }, // over $201,775: $41,024
  { filingStatus: 'married-filing-separately', lowerBound: 25_622_500, publishedBase: 5_844_800 }, // over $256,225: $58,448
  { filingStatus: 'married-filing-separately', lowerBound: 38_435_000, publishedBase: 10_329_175 }, // over $384,350: $103,291.75
] as const;

/** An Earner with no PreTaxDeductions. */
const earner = (grossMonthlyIncome: number, retirement = 0, cafeteria = 0) => ({
  grossMonthlyIncome,
  preTaxDeductions: { retirement, cafeteria },
});

const estimate = (amount: number) => ({ amount, source: 'estimate' as const });
const override = (amount: number) => ({ amount, source: 'override' as const });

/**
 * Golden TaxEstimates G1–G13 (plan.md "Golden cases").
 * `annual` holds each component's exact annual estimate in Cents (before the /12 and rounding),
 * whether or not it is overridden. `expected` is the full monthly TaxEstimate.
 */
export const taxEstimateCases2026 = [
  {
    id: 'G1',
    description: 'single, $5,000/month, 5% state',
    input: { filingStatus: 'single', earners: [earner(500_000)], stateTaxRateBps: 500 },
    // Wages 6,000,000. Taxable 6,000,000 − 1,610,000 = 4,390,000.
    // Federal 124,000 + 12% × (4,390,000 − 1,240,000) = 502,000 → /12 = 41,833.33 → 41,833.
    // SS 6.2% × 6,000,000 = 372,000 → 31,000. Medicare 1.45% × 6,000,000 = 87,000 → 7,250.
    // State 5% × 6,000,000 = 300,000 → 25,000. Take-home 500,000 − 105,083 = 394,917.
    annual: { federal: 502_000, socialSecurity: 372_000, medicare: 87_000, state: 300_000 },
    expected: {
      taxYear: 2026,
      components: {
        federal: estimate(41_833),
        socialSecurity: estimate(31_000),
        medicare: estimate(7_250),
        state: estimate(25_000),
      },
      takeHomePay: 394_917,
    },
  },
  {
    id: 'G2',
    description: 'single, $8,000/month, $500 retirement, $200 cafeteria, no state tax',
    input: {
      filingStatus: 'single',
      earners: [earner(800_000, 50_000, 20_000)],
      stateTaxRateBps: 0,
    },
    // Federal wages 12 × (800,000 − 70,000) = 8,760,000. Taxable 8,760,000 − 1,610,000 = 7,150,000.
    // Federal 580,000 + 22% × (7,150,000 − 5,040,000) = 1,044,200 → 87,016.67 → 87,017.
    // FICA wages 12 × (800,000 − 20,000) = 9,360,000 (retirement does not reduce FICA).
    // SS 6.2% × 9,360,000 = 580,320 → 48,360. Medicare 1.45% × 9,360,000 = 135,720 → 11,310.
    // Take-home 800,000 − 70,000 − 87,017 − 48,360 − 11,310 = 583,313.
    annual: { federal: 1_044_200, socialSecurity: 580_320, medicare: 135_720, state: 0 },
    expected: {
      taxYear: 2026,
      components: {
        federal: estimate(87_017),
        socialSecurity: estimate(48_360),
        medicare: estimate(11_310),
        state: estimate(0),
      },
      takeHomePay: 583_313,
    },
  },
  {
    id: 'G3',
    description: 'married-filing-jointly, two Earners ($16,000 + $6,000/month), 4% state',
    input: {
      filingStatus: 'married-filing-jointly',
      earners: [earner(1_600_000), earner(600_000)],
      stateTaxRateBps: 400,
    },
    // Wages 12 × 2,200,000 = 26,400,000. Taxable 26,400,000 − 3,220,000 = 23,180,000.
    // Federal 3,593,200 + 24% × (23,180,000 − 21,140,000) = 4,082,800 → 340,233.33 → 340,233.
    // SS per Earner: 6.2% × min(19,200,000, 18,450,000) + 6.2% × 7,200,000 = 1,143,900 + 446,400
    //   = 1,590,300 → 132,525.
    // Medicare 1.45% × 26,400,000 + 0.9% × (26,400,000 − 25,000,000) = 382,800 + 12,600
    //   = 395,400 → 32,950.
    // State 4% × 26,400,000 = 1,056,000 → 88,000.
    // Take-home 2,200,000 − 340,233 − 132,525 − 32,950 − 88,000 = 1,606,292.
    annual: { federal: 4_082_800, socialSecurity: 1_590_300, medicare: 395_400, state: 1_056_000 },
    expected: {
      taxYear: 2026,
      components: {
        federal: estimate(340_233),
        socialSecurity: estimate(132_525),
        medicare: estimate(32_950),
        state: estimate(88_000),
      },
      takeHomePay: 1_606_292,
    },
  },
  {
    id: 'G4',
    description: 'head-of-household, $4,000/month, $300 cafeteria, 3% state',
    input: {
      filingStatus: 'head-of-household',
      earners: [earner(400_000, 0, 30_000)],
      stateTaxRateBps: 300,
    },
    // Wages 12 × 370,000 = 4,440,000 (cafeteria reduces every tax).
    // Taxable 4,440,000 − 2,415,000 = 2,025,000.
    // Federal 177,000 + 12% × (2,025,000 − 1,770,000) = 207,600 → 17,300.
    // SS 6.2% × 4,440,000 = 275,280 → 22,940. Medicare 1.45% × 4,440,000 = 64,380 → 5,365.
    // State 3% × 4,440,000 = 133,200 → 11,100.
    // Take-home 400,000 − 30,000 − 17,300 − 22,940 − 5,365 − 11,100 = 313,295.
    annual: { federal: 207_600, socialSecurity: 275_280, medicare: 64_380, state: 133_200 },
    expected: {
      taxYear: 2026,
      components: {
        federal: estimate(17_300),
        socialSecurity: estimate(22_940),
        medicare: estimate(5_365),
        state: estimate(11_100),
      },
      takeHomePay: 313_295,
    },
  },
  {
    id: 'G5',
    description: 'married-filing-separately, $25,000/month, no state tax',
    input: {
      filingStatus: 'married-filing-separately',
      earners: [earner(2_500_000)],
      stateTaxRateBps: 0,
    },
    // Wages 30,000,000. Taxable 30,000,000 − 1,610,000 = 28,390,000.
    // Federal 5,844,800 + 35% × (28,390,000 − 25,622,500) = 6,813,425 → 567,785.42 → 567,785.
    // SS 6.2% × 18,450,000 (wage base) = 1,143,900 → 95,325.
    // Medicare 1.45% × 30,000,000 + 0.9% × (30,000,000 − 12,500,000) = 435,000 + 157,500
    //   = 592,500 → 49,375.
    // Take-home 2,500,000 − 567,785 − 95,325 − 49,375 = 1,787,515.
    annual: { federal: 6_813_425, socialSecurity: 1_143_900, medicare: 592_500, state: 0 },
    expected: {
      taxYear: 2026,
      components: {
        federal: estimate(567_785),
        socialSecurity: estimate(95_325),
        medicare: estimate(49_375),
        state: estimate(0),
      },
      takeHomePay: 1_787_515,
    },
  },
  {
    id: 'G6',
    description: 'single, $100,000/month (top bracket), 10% state',
    input: { filingStatus: 'single', earners: [earner(10_000_000)], stateTaxRateBps: 1000 },
    // Wages 120,000,000. Taxable 120,000,000 − 1,610,000 = 118,390,000.
    // Federal 19,297,925 + 37% × (118,390,000 − 64,060,000) = 39,400,025 → 3,283,335.42 → 3,283,335.
    // SS 1,143,900 (wage base) → 95,325.
    // Medicare 1.45% × 120,000,000 + 0.9% × (120,000,000 − 20,000,000) = 1,740,000 + 900,000
    //   = 2,640,000 → 220,000.
    // State 10% × 120,000,000 = 12,000,000 → 1,000,000.
    // Take-home 10,000,000 − 3,283,335 − 95,325 − 220,000 − 1,000,000 = 5,401,340.
    annual: {
      federal: 39_400_025,
      socialSecurity: 1_143_900,
      medicare: 2_640_000,
      state: 12_000_000,
    },
    expected: {
      taxYear: 2026,
      components: {
        federal: estimate(3_283_335),
        socialSecurity: estimate(95_325),
        medicare: estimate(220_000),
        state: estimate(1_000_000),
      },
      takeHomePay: 5_401_340,
    },
  },
  {
    id: 'G7',
    description: 'single, $1,000/month: below the standard deduction (EC-2)',
    input: { filingStatus: 'single', earners: [earner(100_000)], stateTaxRateBps: 0 },
    // Wages 1,200,000 ≤ standard deduction 1,610,000 → taxable 0 → federal 0.
    // SS 6.2% × 1,200,000 = 74,400 → 6,200. Medicare 1.45% × 1,200,000 = 17,400 → 1,450.
    // Take-home 100,000 − 6,200 − 1,450 = 92,350.
    annual: { federal: 0, socialSecurity: 74_400, medicare: 17_400, state: 0 },
    expected: {
      taxYear: 2026,
      components: {
        federal: estimate(0),
        socialSecurity: estimate(6_200),
        medicare: estimate(1_450),
        state: estimate(0),
      },
      takeHomePay: 92_350,
    },
  },
  {
    id: 'G8',
    description: 'single, $3,010/month: Medicare lands exactly on a half cent (AC-3)',
    input: { filingStatus: 'single', earners: [earner(301_000)], stateTaxRateBps: 0 },
    // Wages 3,612,000. Taxable 3,612,000 − 1,610,000 = 2,002,000.
    // Federal 124,000 + 12% × (2,002,000 − 1,240,000) = 215,440 → 17,953.33 → 17,953.
    // SS 6.2% × 3,612,000 = 223,944 → 18,662.
    // Medicare 1.45% × 3,612,000 = 52,374 → /12 = 4,364.5 exactly → half away from zero → 4,365.
    // Take-home 301,000 − 17,953 − 18,662 − 4,365 = 260,020.
    annual: { federal: 215_440, socialSecurity: 223_944, medicare: 52_374, state: 0 },
    expected: {
      taxYear: 2026,
      components: {
        federal: estimate(17_953),
        socialSecurity: estimate(18_662),
        medicare: estimate(4_365),
        state: estimate(0),
      },
      takeHomePay: 260_020,
    },
  },
  {
    id: 'G9',
    description: 'G1 with TaxOverrides: federal $400, state $0 (AC-8)',
    input: {
      filingStatus: 'single',
      earners: [earner(500_000)],
      stateTaxRateBps: 500,
      overrides: { federal: 40_000, state: 0 },
    },
    // Estimates as in G1. Overrides replace federal (41,833 → 40,000) and state (25,000 → 0).
    // Take-home 500,000 − 40,000 − 31,000 − 7,250 − 0 = 421,750.
    annual: { federal: 502_000, socialSecurity: 372_000, medicare: 87_000, state: 300_000 },
    expected: {
      taxYear: 2026,
      components: {
        federal: override(40_000),
        socialSecurity: estimate(31_000),
        medicare: estimate(7_250),
        state: override(0),
      },
      takeHomePay: 421_750,
    },
  },
  {
    id: 'G10',
    description: 'single, $0 gross, 5% state (EC-1)',
    input: { filingStatus: 'single', earners: [earner(0)], stateTaxRateBps: 500 },
    // Every base is 0, so every tax is 0.
    annual: { federal: 0, socialSecurity: 0, medicare: 0, state: 0 },
    expected: {
      taxYear: 2026,
      components: {
        federal: estimate(0),
        socialSecurity: estimate(0),
        medicare: estimate(0),
        state: estimate(0),
      },
      takeHomePay: 0,
    },
  },
  {
    id: 'G11',
    description: 'married-filing-jointly, one Earner, $10,000/month, $1,000 retirement',
    input: {
      filingStatus: 'married-filing-jointly',
      earners: [earner(1_000_000, 100_000)],
      stateTaxRateBps: 0,
    },
    // Federal wages 12 × 900,000 = 10,800,000. Taxable 10,800,000 − 3,220,000 = 7,580,000.
    // Federal 248,000 + 12% × (7,580,000 − 2,480,000) = 860,000 → 71,666.67 → 71,667.
    // FICA wages 12 × 1,000,000 = 12,000,000. SS 6.2% → 744,000 → 62,000.
    // Medicare 1.45% → 174,000 → 14,500.
    // Take-home 1,000,000 − 100,000 − 71,667 − 62,000 − 14,500 = 751,833.
    annual: { federal: 860_000, socialSecurity: 744_000, medicare: 174_000, state: 0 },
    expected: {
      taxYear: 2026,
      components: {
        federal: estimate(71_667),
        socialSecurity: estimate(62_000),
        medicare: estimate(14_500),
        state: estimate(0),
      },
      takeHomePay: 751_833,
    },
  },
  {
    id: 'G12',
    description: 'single, $1,000/month, federal TaxOverride $2,000: negative take-home (EC-9)',
    input: {
      filingStatus: 'single',
      earners: [earner(100_000)],
      stateTaxRateBps: 0,
      overrides: { federal: 200_000 },
    },
    // Estimates as in G7. The override replaces federal (0 → 200,000), applied as given.
    // Take-home 100,000 − 200,000 − 6,200 − 1,450 = −107,650 (no clamping).
    annual: { federal: 0, socialSecurity: 74_400, medicare: 17_400, state: 0 },
    expected: {
      taxYear: 2026,
      components: {
        federal: override(200_000),
        socialSecurity: estimate(6_200),
        medicare: estimate(1_450),
        state: estimate(0),
      },
      takeHomePay: -107_650,
    },
  },
  {
    id: 'G13',
    description: 'single, $1,000/month, all of it deferred to retirement (EC-15)',
    input: {
      filingStatus: 'single',
      earners: [earner(100_000, 100_000)],
      stateTaxRateBps: 0,
    },
    // Federal and state wages 0. FICA wages 1,200,000 (retirement does not reduce FICA).
    // SS 74,400 → 6,200. Medicare 17,400 → 1,450.
    // Take-home 100,000 − 100,000 − 6,200 − 1,450 = −7,650 (no clamping).
    annual: { federal: 0, socialSecurity: 74_400, medicare: 17_400, state: 0 },
    expected: {
      taxYear: 2026,
      components: {
        federal: estimate(0),
        socialSecurity: estimate(6_200),
        medicare: estimate(1_450),
        state: estimate(0),
      },
      takeHomePay: -7_650,
    },
  },
] as const;
