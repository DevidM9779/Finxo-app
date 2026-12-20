import { describe, expect, it } from 'vitest';

import {
  EarnerSchema,
  FilingStatusSchema,
  TaxEstimateSchema,
  TaxInputSchema,
  TaxYearTableSchema,
} from '@/schemas/tax';

/** An Earner with $5,000/month gross and no PreTaxDeductions. */
const earner = { grossMonthlyIncome: 500_000, preTaxDeductions: { retirement: 0, cafeteria: 0 } };

/** A valid TaxInput for one `single` Earner; tests override single fields. */
const validInput = { filingStatus: 'single', earners: [earner], stateTaxRateBps: 500 };

describe('FilingStatusSchema', () => {
  it.each(['single', 'married-filing-jointly', 'married-filing-separately', 'head-of-household'])(
    'accepts %s',
    (status) => {
      expect(FilingStatusSchema.parse(status)).toBe(status);
    },
  );

  it.each(['married', 'surviving-spouse'])('rejects %s', (status) => {
    expect(FilingStatusSchema.safeParse(status).success).toBe(false);
  });
});

describe('EarnerSchema', () => {
  it('accepts PreTaxDeductions that add up to exactly the gross pay (EC-6)', () => {
    const input = {
      grossMonthlyIncome: 100_000,
      preTaxDeductions: { retirement: 60_000, cafeteria: 40_000 },
    };
    expect(EarnerSchema.parse(input)).toEqual(input);
  });

  it('rejects PreTaxDeductions larger than the gross pay (EC-6)', () => {
    const input = {
      grossMonthlyIncome: 100_000,
      preTaxDeductions: { retirement: 60_000, cafeteria: 40_001 },
    };
    expect(EarnerSchema.safeParse(input).success).toBe(false);
  });
});

describe('TaxInputSchema', () => {
  it('accepts a valid single-Earner input and defaults overrides to {} (EC-14)', () => {
    expect(TaxInputSchema.parse(validInput)).toEqual({ ...validInput, overrides: {} });
  });

  it('accepts two Earners for married-filing-jointly (EC-7)', () => {
    const input = {
      ...validInput,
      filingStatus: 'married-filing-jointly',
      earners: [earner, earner],
    };
    expect(TaxInputSchema.safeParse(input).success).toBe(true);
  });

  it.each(['single', 'head-of-household', 'married-filing-separately'])(
    'rejects two Earners for %s (EC-7)',
    (filingStatus) => {
      const input = { ...validInput, filingStatus, earners: [earner, earner] };
      expect(TaxInputSchema.safeParse(input).success).toBe(false);
    },
  );

  it.each([
    ['zero Earners', []],
    ['three Earners', [earner, earner, earner]],
  ])('rejects %s (EC-7)', (_label, earners) => {
    const input = { ...validInput, filingStatus: 'married-filing-jointly', earners };
    expect(TaxInputSchema.safeParse(input).success).toBe(false);
  });

  it.each([0, 2000])('accepts stateTaxRateBps %d (EC-8)', (stateTaxRateBps) => {
    expect(TaxInputSchema.safeParse({ ...validInput, stateTaxRateBps }).success).toBe(true);
  });

  it.each([2001, -1, 5.5])('rejects stateTaxRateBps %d (EC-8)', (stateTaxRateBps) => {
    expect(TaxInputSchema.safeParse({ ...validInput, stateTaxRateBps }).success).toBe(false);
  });

  it.each([
    ['a negative gross', { ...earner, grossMonthlyIncome: -1 }],
    ['a fractional gross', { ...earner, grossMonthlyIncome: 100.5 }],
    ['a string gross', { ...earner, grossMonthlyIncome: '500000' }],
    ['a negative deduction', { ...earner, preTaxDeductions: { retirement: -1, cafeteria: 0 } }],
    ['a fractional deduction', { ...earner, preTaxDeductions: { retirement: 0, cafeteria: 0.5 } }],
  ])('rejects %s (EC-13)', (_label, badEarner) => {
    expect(TaxInputSchema.safeParse({ ...validInput, earners: [badEarner] }).success).toBe(false);
  });

  it.each([
    ['a negative override', { federal: -1 }],
    ['a fractional override', { state: 10.5 }],
    ['a string override', { medicare: '100' }],
  ])('rejects %s (EC-13)', (_label, overrides) => {
    expect(TaxInputSchema.safeParse({ ...validInput, overrides }).success).toBe(false);
  });

  it('accepts a TaxOverride of 0 (EC-14)', () => {
    const parsed = TaxInputSchema.parse({ ...validInput, overrides: { federal: 0 } });
    expect(parsed.overrides).toEqual({ federal: 0 });
  });

  it('rejects an unknown filing status', () => {
    expect(TaxInputSchema.safeParse({ ...validInput, filingStatus: 'married' }).success).toBe(
      false,
    );
  });
});

/** A minimal valid TaxYearTable: one open 10% bracket for every FilingStatus. */
function minimalTable() {
  const schedule = () => ({
    standardDeduction: 1_000_000,
    // Raw, unparsed input, so tests can build invalid ladders.
    brackets: [{ upTo: null, rateBps: 1000 }] as unknown[],
  });
  return {
    taxYear: 2026,
    federal: {
      single: schedule(),
      'married-filing-jointly': schedule(),
      'married-filing-separately': schedule(),
      'head-of-household': schedule(),
    },
    socialSecurity: { rateBps: 620, wageBase: 18_450_000 },
    medicare: {
      rateBps: 145,
      additionalRateBps: 90,
      additionalThreshold: {
        single: 20_000_000,
        'married-filing-jointly': 25_000_000,
        'married-filing-separately': 12_500_000,
        'head-of-household': 20_000_000,
      },
    },
  };
}

describe('TaxYearTableSchema', () => {
  it('accepts a minimal valid table with one open bracket', () => {
    expect(TaxYearTableSchema.safeParse(minimalTable()).success).toBe(true);
  });

  it('accepts ascending brackets with only the last one open', () => {
    const table = minimalTable();
    table.federal.single.brackets = [
      { upTo: 1_000_000, rateBps: 1000 },
      { upTo: 5_000_000, rateBps: 1200 },
      { upTo: null, rateBps: 2200 },
    ];
    expect(TaxYearTableSchema.safeParse(table).success).toBe(true);
  });

  it('rejects brackets whose upTo is not strictly ascending', () => {
    const table = minimalTable();
    table.federal.single.brackets = [
      { upTo: 5_000_000, rateBps: 1000 },
      { upTo: 5_000_000, rateBps: 1200 },
      { upTo: null, rateBps: 2200 },
    ];
    expect(TaxYearTableSchema.safeParse(table).success).toBe(false);
  });

  it('rejects descending upTo values', () => {
    const table = minimalTable();
    table.federal.single.brackets = [
      { upTo: 5_000_000, rateBps: 1000 },
      { upTo: 1_000_000, rateBps: 1200 },
      { upTo: null, rateBps: 2200 },
    ];
    expect(TaxYearTableSchema.safeParse(table).success).toBe(false);
  });

  it('rejects an open (null) upTo before the last bracket', () => {
    const table = minimalTable();
    table.federal.single.brackets = [
      { upTo: null, rateBps: 1000 },
      { upTo: null, rateBps: 1200 },
    ];
    expect(TaxYearTableSchema.safeParse(table).success).toBe(false);
  });

  it('rejects a last bracket that is not open', () => {
    const table = minimalTable();
    table.federal.single.brackets = [{ upTo: 1_000_000, rateBps: 1000 }];
    expect(TaxYearTableSchema.safeParse(table).success).toBe(false);
  });

  it('rejects a table missing a FilingStatus', () => {
    const table = minimalTable();
    const federal: Partial<typeof table.federal> = { ...table.federal };
    delete federal['head-of-household'];
    expect(TaxYearTableSchema.safeParse({ ...table, federal }).success).toBe(false);
  });

  it('rejects non-integer bps', () => {
    const table = minimalTable();
    table.socialSecurity.rateBps = 6.2;
    expect(TaxYearTableSchema.safeParse(table).success).toBe(false);
  });
});

describe('TaxEstimateSchema', () => {
  const component = (amount: number) => ({ amount, source: 'estimate' });
  const estimate = {
    taxYear: 2026,
    components: {
      federal: component(41_833),
      socialSecurity: component(31_000),
      medicare: component(7_250),
      state: { amount: 0, source: 'override' },
    },
    takeHomePay: -7_650,
  };

  it('accepts a negative takeHomePay (EC-9, EC-15)', () => {
    expect(TaxEstimateSchema.parse(estimate)).toEqual(estimate);
  });

  it('rejects an unknown source', () => {
    const bad = {
      ...estimate,
      components: { ...estimate.components, federal: { amount: 1, source: 'guess' } },
    };
    expect(TaxEstimateSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects fractional cents', () => {
    expect(TaxEstimateSchema.safeParse({ ...estimate, takeHomePay: 0.5 }).success).toBe(false);
  });
});
