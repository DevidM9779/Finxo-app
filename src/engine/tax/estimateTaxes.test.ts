import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { taxEstimateCases2026 } from '@/engine/__fixtures__/tax2026';
import { cents } from '@/engine/money';
import {
  FilingStatusSchema,
  TaxComponentSchema,
  TaxInputSchema,
  type Earner,
  type TaxEstimate,
  type TaxInput,
} from '@/schemas/tax';

import { estimateTaxes } from './estimateTaxes';
import { annualFederalIncomeTaxCentBps, annualFederalTaxableIncome } from './federal';
import { annualMedicareCentBps, annualSocialSecurityCentBps } from './fica';
import { taxYear2026 } from './taxYear2026';

const components = TaxComponentSchema.options;

function goldenCase(id: string) {
  const golden = taxEstimateCases2026.find((c) => c.id === id);
  if (!golden) {
    throw new Error(`Missing golden case ${id}`);
  }
  return { golden, input: TaxInputSchema.parse(golden.input) };
}

function earner(gross: number, retirement = 0, cafeteria = 0): Earner {
  return {
    grossMonthlyIncome: cents(gross),
    preTaxDeductions: { retirement: cents(retirement), cafeteria: cents(cafeteria) },
  };
}

/** An Earner with gross up to $10M/month and PreTaxDeductions that fit inside the gross. */
const arbitraryEarner = (options: { retirement: boolean }) =>
  fc
    .record({
      gross: fc.integer({ min: 0, max: 1_000_000_000 }),
      cafeteriaShare: fc.double({ min: 0, max: 1, noNaN: true }),
      retirementShare: fc.double({ min: 0, max: 1, noNaN: true }),
    })
    .map(({ gross, cafeteriaShare, retirementShare }) => {
      const cafeteria = Math.floor(gross * cafeteriaShare);
      const retirement = options.retirement ? Math.floor((gross - cafeteria) * retirementShare) : 0;
      return earner(gross, retirement, cafeteria);
    });

/** A valid TaxInput with no TaxOverrides: two Earners only for married-filing-jointly. */
const arbitraryInput = (options = { retirement: true }) =>
  fc
    .record({
      filingStatus: fc.constantFrom(...FilingStatusSchema.options),
      first: arbitraryEarner(options),
      second: fc.option(arbitraryEarner(options), { nil: undefined }),
      stateTaxRateBps: fc.integer({ min: 0, max: 2000 }),
    })
    .map(({ filingStatus, first, second, stateTaxRateBps }): TaxInput => ({
      filingStatus,
      earners:
        filingStatus === 'married-filing-jointly' && second !== undefined
          ? [first, second]
          : [first],
      stateTaxRateBps,
      overrides: {},
    }));

const sumGross = (input: TaxInput) =>
  input.earners.reduce((total, e) => total + e.grossMonthlyIncome, 0);
const sumPreTax = (input: TaxInput) =>
  input.earners.reduce(
    (total, e) => total + e.preTaxDeductions.retirement + e.preTaxDeductions.cafeteria,
    0,
  );
const sumTaxes = (estimate: TaxEstimate) =>
  components.reduce((total, c) => total + estimate.components[c].amount, 0);

/** Each component's exact annual amount in cent·bps, computed from the parts. */
function exactAnnualCentBps(input: TaxInput) {
  const schedule = taxYear2026.federal[input.filingStatus];
  const stateWages = input.earners.reduce(
    (total, e) =>
      total +
      12 * (e.grossMonthlyIncome - e.preTaxDeductions.retirement - e.preTaxDeductions.cafeteria),
    0,
  );
  return {
    federal: annualFederalIncomeTaxCentBps(
      annualFederalTaxableIncome(input.earners, schedule.standardDeduction),
      schedule.brackets,
    ),
    socialSecurity: annualSocialSecurityCentBps(input.earners, taxYear2026.socialSecurity),
    medicare: annualMedicareCentBps(input.earners, input.filingStatus, taxYear2026.medicare),
    state: stateWages * input.stateTaxRateBps,
  };
}

describe('estimateTaxes: golden cases', () => {
  it.each(['G1', 'G2', 'G3', 'G4', 'G5', 'G7', 'G8', 'G10', 'G11', 'G13'])(
    'matches golden case %s',
    (id) => {
      const { golden, input } = goldenCase(id);
      expect(estimateTaxes(input, taxYear2026)).toEqual(golden.expected);
    },
  );

  it('rounds a half-cent Medicare amount half away from zero (G8, AC-3)', () => {
    const { input } = goldenCase('G8');
    // 1.45% × 3,612,000 / 12 = 4,364.5 exactly.
    expect(exactAnnualCentBps(input).medicare / 120_000).toBe(4_364.5);
    expect(estimateTaxes(input, taxYear2026).components.medicare.amount).toBe(4_365);
  });
});

describe('estimateTaxes: properties', () => {
  it('conserves every cent: gross = PreTaxDeductions + taxes + Take-home pay (P1, AC-9)', () => {
    fc.assert(
      fc.property(arbitraryInput(), (input) => {
        const estimate = estimateTaxes(input, taxYear2026);
        expect(sumPreTax(input) + sumTaxes(estimate) + estimate.takeHomePay).toBe(sumGross(input));
      }),
    );
  });

  it('rounds each component once, to within half a cent of its exact monthly share (P2, AC-3)', () => {
    fc.assert(
      fc.property(arbitraryInput(), (input) => {
        const estimate = estimateTaxes(input, taxYear2026);
        const exact = exactAnnualCentBps(input);
        for (const c of components) {
          const { amount, source } = estimate.components[c];
          expect(source).toBe('estimate');
          expect(Number.isSafeInteger(amount)).toBe(true);
          expect(Math.abs(amount - exact[c] / 120_000)).toBeLessThanOrEqual(0.5);
        }
        expect(estimate.taxYear).toBe(2026);
      }),
    );
  });

  it('never gives negative Take-home pay without overrides or retirement deferrals (P7)', () => {
    fc.assert(
      fc.property(arbitraryInput({ retirement: false }), (input) => {
        expect(estimateTaxes(input, taxYear2026).takeHomePay).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('is deterministic and does not mutate its arguments (P9, AC-10)', () => {
    fc.assert(
      fc.property(arbitraryInput(), (input) => {
        const inputBefore = structuredClone(input);
        const tableBefore = structuredClone(taxYear2026);
        const first = estimateTaxes(input, taxYear2026);
        const second = estimateTaxes(input, taxYear2026);
        expect(second).toEqual(first);
        expect(input).toEqual(inputBefore);
        expect(taxYear2026).toEqual(tableBefore);
      }),
    );
  });

  it('gives the same result when a zero second Earner is added (P10, EC-11)', () => {
    fc.assert(
      fc.property(arbitraryInput(), (input) => {
        const [first] = input.earners;
        if (first === undefined) {
          throw new Error('TaxInput always has an Earner');
        }
        const single: TaxInput = {
          ...input,
          filingStatus: 'married-filing-jointly',
          earners: [first],
        };
        const withZero: TaxInput = { ...single, earners: [first, earner(0)] };
        expect(estimateTaxes(withZero, taxYear2026)).toEqual(estimateTaxes(single, taxYear2026));
      }),
    );
  });

  it('marks every component as an estimate when overrides is empty (EC-14)', () => {
    const { input } = goldenCase('G1');
    const estimate = estimateTaxes({ ...input, overrides: {} }, taxYear2026);
    for (const c of components) {
      expect(estimate.components[c].source).toBe('estimate');
    }
  });
});

/** Optional TaxOverrides for any subset of components, 0 to $10M each. */
const arbitraryOverrides = fc
  .record(
    {
      federal: fc.integer({ min: 0, max: 1_000_000_000 }),
      socialSecurity: fc.integer({ min: 0, max: 1_000_000_000 }),
      medicare: fc.integer({ min: 0, max: 1_000_000_000 }),
      state: fc.integer({ min: 0, max: 1_000_000_000 }),
    },
    { requiredKeys: [] },
  )
  .map((raw) => TaxInputSchema.shape.overrides.parse(raw));

describe('estimateTaxes: TaxOverrides', () => {
  it.each(['G9', 'G12'])('matches golden case %s', (id) => {
    const { golden, input } = goldenCase(id);
    expect(estimateTaxes(input, taxYear2026)).toEqual(golden.expected);
  });

  it('applies a TaxOverride of 0 as given (EC-9)', () => {
    const { input } = goldenCase('G1');
    const estimate = estimateTaxes({ ...input, overrides: { medicare: cents(0) } }, taxYear2026);
    expect(estimate.components.medicare).toEqual({ amount: 0, source: 'override' });
  });

  it('changes only the overridden components and Take-home pay (P8, AC-8)', () => {
    fc.assert(
      fc.property(arbitraryInput(), arbitraryOverrides, (input, overrides) => {
        const base = estimateTaxes(input, taxYear2026);
        const overridden = estimateTaxes({ ...input, overrides }, taxYear2026);
        for (const c of components) {
          const value = overrides[c];
          if (value === undefined) {
            expect(overridden.components[c]).toEqual(base.components[c]);
          } else {
            expect(overridden.components[c]).toEqual({ amount: value, source: 'override' });
          }
        }
      }),
    );
  });

  it('conserves every cent with any TaxOverrides, even below zero (P1, AC-9, EC-9)', () => {
    fc.assert(
      fc.property(arbitraryInput(), arbitraryOverrides, (input, overrides) => {
        const withOverrides = { ...input, overrides };
        const estimate = estimateTaxes(withOverrides, taxYear2026);
        expect(sumPreTax(withOverrides) + sumTaxes(estimate) + estimate.takeHomePay).toBe(
          sumGross(withOverrides),
        );
      }),
    );
  });
});

describe('estimateTaxes: huge values (EC-10)', () => {
  it('matches golden case G6: $100,000/month, top bracket, Additional Medicare', () => {
    const { golden, input } = goldenCase('G6');
    expect(estimateTaxes(input, taxYear2026)).toEqual(golden.expected);
  });

  it('computes any gross up to $10M/month per Earner with safe-integer outputs (P12)', () => {
    fc.assert(
      fc.property(arbitraryInput(), (input) => {
        const estimate = estimateTaxes(input, taxYear2026);
        for (const c of components) {
          expect(Number.isSafeInteger(estimate.components[c].amount)).toBe(true);
        }
        expect(Number.isSafeInteger(estimate.takeHomePay)).toBe(true);
      }),
    );
  });

  it('never lowers an estimated component when an Earner earns more (P11)', () => {
    fc.assert(
      fc.property(
        arbitraryInput(),
        fc.integer({ min: 0, max: 1_000_000_000 }),
        (input, raise) => {
          const [first, ...rest] = input.earners;
          if (first === undefined) {
            throw new Error('TaxInput always has an Earner');
          }
          const raised: TaxInput = {
            ...input,
            earners: [
              { ...first, grossMonthlyIncome: cents(first.grossMonthlyIncome + raise) },
              ...rest,
            ],
          };
          const before = estimateTaxes(input, taxYear2026);
          const after = estimateTaxes(raised, taxYear2026);
          for (const c of components) {
            expect(after.components[c].amount).toBeGreaterThanOrEqual(before.components[c].amount);
          }
        },
      ),
    );
  });

  it('throws a RangeError instead of losing precision past the safe-integer range', () => {
    const input: TaxInput = {
      filingStatus: 'single',
      earners: [earner(Number.MAX_SAFE_INTEGER)],
      stateTaxRateBps: 0,
      overrides: {},
    };
    expect(() => estimateTaxes(input, taxYear2026)).toThrow(RangeError);
  });
});
