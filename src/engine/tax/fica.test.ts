import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { taxEstimateCases2026 } from '@/engine/__fixtures__/tax2026';
import { cents } from '@/engine/money';
import { FilingStatusSchema, TaxInputSchema, type Earner } from '@/schemas/tax';

import { annualMedicareCentBps, annualSocialSecurityCentBps } from './fica';
import { taxYear2026 } from './taxYear2026';

/** cent·bps per Cent at 100%: annual tax in Cents = cent·bps / 10,000. */
const BPS_PER_WHOLE = 10_000;
const { socialSecurity, medicare } = taxYear2026;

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
const arbitraryEarner = fc
  .record({
    gross: fc.integer({ min: 0, max: 1_000_000_000 }),
    cafeteriaShare: fc.double({ min: 0, max: 1, noNaN: true }),
    retirementShare: fc.double({ min: 0, max: 1, noNaN: true }),
  })
  .map(({ gross, cafeteriaShare, retirementShare }) => {
    const cafeteria = Math.floor(gross * cafeteriaShare);
    const retirement = Math.floor((gross - cafeteria) * retirementShare);
    return earner(gross, retirement, cafeteria);
  });
const arbitraryEarners = fc.array(arbitraryEarner, { minLength: 1, maxLength: 2 });
const filingStatus = fc.constantFrom(...FilingStatusSchema.options);

/** Annual Social Security and Medicare wages: 12 × (gross − cafeteria). */
const ficaWages = ({ grossMonthlyIncome, preTaxDeductions }: Earner) =>
  12 * (grossMonthlyIncome - preTaxDeductions.cafeteria);

describe('annualSocialSecurityCentBps', () => {
  it.each(['G2', 'G3', 'G5', 'G6'])(
    'matches the annual Social Security of golden case %s',
    (id) => {
      const { golden, input } = goldenCase(id);
      expect(annualSocialSecurityCentBps(input.earners, socialSecurity)).toBe(
        golden.annual.socialSecurity * BPS_PER_WHOLE,
      );
    },
  );

  it('caps an Earner at the wage base: exactly at and just above it give $11,439 (EC-4)', () => {
    // 12 × 1,537,500 = 18,450,000 (exactly the base); 12 × 1,537,501 = 18,450,012.
    const atBase = annualSocialSecurityCentBps([earner(1_537_500)], socialSecurity);
    const aboveBase = annualSocialSecurityCentBps([earner(1_537_501)], socialSecurity);
    expect(atBase).toBe(1_143_900 * BPS_PER_WHOLE);
    expect(aboveBase).toBe(1_143_900 * BPS_PER_WHOLE);
  });

  it('caps one cent above the wage base (EC-4)', () => {
    // A wage base one cent below the wages: 18,450,000 annual wages, base 18,449,999.
    const base = { ...socialSecurity, wageBase: cents(18_449_999) };
    expect(annualSocialSecurityCentBps([earner(1_537_500)], base)).toBe(620 * 18_449_999);
  });

  it('applies the wage base per Earner (P5, AC-5, EC-12)', () => {
    fc.assert(
      fc.property(arbitraryEarners, (earners) => {
        const expected = earners.reduce(
          (total, e) => total + 620 * Math.min(ficaWages(e), 18_450_000),
          0,
        );
        expect(annualSocialSecurityCentBps(earners, socialSecurity)).toBe(expected);
      }),
    );
  });

  it('never exceeds the wage-base maximum for a single Earner (P5)', () => {
    fc.assert(
      fc.property(arbitraryEarner, (e) => {
        expect(annualSocialSecurityCentBps([e], socialSecurity)).toBeLessThanOrEqual(
          1_143_900 * BPS_PER_WHOLE,
        );
      }),
    );
  });

  it('does not cap two Earners who are each under the wage base (EC-12)', () => {
    // 12 × 1,000,000 = 12,000,000 each; 24,000,000 combined is above the base.
    const total = annualSocialSecurityCentBps(
      [earner(1_000_000), earner(1_000_000)],
      socialSecurity,
    );
    expect(total).toBe(620 * 24_000_000);
  });
});

describe('annualMedicareCentBps', () => {
  it.each(['G2', 'G3', 'G5', 'G6'])('matches the annual Medicare of golden case %s', (id) => {
    const { golden, input } = goldenCase(id);
    expect(annualMedicareCentBps(input.earners, input.filingStatus, medicare)).toBe(
      golden.annual.medicare * BPS_PER_WHOLE,
    );
  });

  // Monthly ×12 wages can't land exactly on $200k, so these tests move the threshold instead.
  it('adds no Additional Medicare at exactly the threshold (EC-5)', () => {
    // 12 × 1,666,666 = 19,999,992.
    const table = {
      ...medicare,
      additionalThreshold: { ...medicare.additionalThreshold, single: cents(19_999_992) },
    };
    expect(annualMedicareCentBps([earner(1_666_666)], 'single', table)).toBe(145 * 19_999_992);
  });

  it('adds 0.9% only on the excess over the threshold (EC-5)', () => {
    // Wages 19,999,992 are exactly 100 over a 19,999,892 threshold.
    const table = {
      ...medicare,
      additionalThreshold: { ...medicare.additionalThreshold, single: cents(19_999_892) },
    };
    expect(annualMedicareCentBps([earner(1_666_666)], 'single', table)).toBe(
      145 * 19_999_992 + 90 * 100,
    );
  });

  it('uses the combined wages of both Earners against the joint threshold (G3, AC-6)', () => {
    const combined = 12 * (1_600_000 + 600_000);
    expect(
      annualMedicareCentBps(
        [earner(1_600_000), earner(600_000)],
        'married-filing-jointly',
        medicare,
      ),
    ).toBe(145 * combined + 90 * (combined - 25_000_000));
  });

  it('is at least 1.45% of wages, with no surtax at or below the threshold (P6)', () => {
    fc.assert(
      fc.property(arbitraryEarners, filingStatus, (earners, status) => {
        const wages = earners.reduce((total, e) => total + ficaWages(e), 0);
        const tax = annualMedicareCentBps(earners, status, medicare);
        expect(tax).toBeGreaterThanOrEqual(145 * wages);
        if (wages <= medicare.additionalThreshold[status]) {
          expect(tax).toBe(145 * wages);
        }
      }),
    );
  });
});

describe('FICA and retirement PreTaxDeductions', () => {
  it('never changes when only the retirement deferral changes (P4, AC-4)', () => {
    fc.assert(
      fc.property(
        arbitraryEarner,
        fc.double({ min: 0, max: 1, noNaN: true }),
        filingStatus,
        (e, share, status) => {
          const room = e.grossMonthlyIncome - e.preTaxDeductions.cafeteria;
          const changed: Earner = {
            ...e,
            preTaxDeductions: {
              ...e.preTaxDeductions,
              retirement: cents(Math.floor(room * share)),
            },
          };
          expect(annualSocialSecurityCentBps([changed], socialSecurity)).toBe(
            annualSocialSecurityCentBps([e], socialSecurity),
          );
          expect(annualMedicareCentBps([changed], status, medicare)).toBe(
            annualMedicareCentBps([e], status, medicare),
          );
        },
      ),
    );
  });
});
