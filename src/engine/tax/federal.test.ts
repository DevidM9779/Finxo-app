import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { federalBracketBases2026, taxEstimateCases2026 } from '@/engine/__fixtures__/tax2026';
import { cents } from '@/engine/money';
import { FilingStatusSchema, TaxInputSchema } from '@/schemas/tax';

import { annualFederalIncomeTaxCentBps, annualFederalTaxableIncome } from './federal';
import { taxYear2026 } from './taxYear2026';

/** cent·bps per Cent at 100%: annual tax in Cents = cent·bps / 10,000. */
const BPS_PER_WHOLE = 10_000;

/** A golden case from the fixture, parsed through the schema like any engine input. */
function goldenCase(id: string) {
  const golden = taxEstimateCases2026.find((c) => c.id === id);
  if (!golden) {
    throw new Error(`Missing golden case ${id}`);
  }
  return { golden, input: TaxInputSchema.parse(golden.input) };
}

function annualFederalFor(id: string): number {
  const { input } = goldenCase(id);
  const schedule = taxYear2026.federal[input.filingStatus];
  const taxable = annualFederalTaxableIncome(input.earners, schedule.standardDeduction);
  return annualFederalIncomeTaxCentBps(taxable, schedule.brackets);
}

const filingStatus = fc.constantFrom(...FilingStatusSchema.options);
/** Annual taxable income up to $120M, in Cents. */
const taxableIncome = fc.integer({ min: 0, max: 12_000_000_000 });

describe('annualFederalIncomeTaxCentBps', () => {
  it.each(federalBracketBases2026)(
    'matches the Rev. Proc. 2025-32 base for $filingStatus at $lowerBound (golden)',
    ({ filingStatus: status, lowerBound, publishedBase }) => {
      const { brackets } = taxYear2026.federal[status];
      expect(annualFederalIncomeTaxCentBps(cents(lowerBound), brackets)).toBe(
        publishedBase * BPS_PER_WHOLE,
      );
    },
  );

  it.each(['G1', 'G2', 'G3', 'G5', 'G6', 'G11'])(
    'matches the annual federal tax of golden case %s',
    (id) => {
      expect(annualFederalFor(id)).toBe(goldenCase(id).golden.annual.federal * BPS_PER_WHOLE);
    },
  );

  it('is 0 at 0, non-decreasing, and its marginal rate never exceeds 37% (P3, EC-3)', () => {
    fc.assert(
      fc.property(filingStatus, taxableIncome, taxableIncome, (status, a, b) => {
        const { brackets } = taxYear2026.federal[status];
        const [low, high] = a <= b ? [a, b] : [b, a];
        const taxLow = annualFederalIncomeTaxCentBps(cents(low), brackets);
        const taxHigh = annualFederalIncomeTaxCentBps(cents(high), brackets);
        expect(annualFederalIncomeTaxCentBps(cents(0), brackets)).toBe(0);
        expect(taxHigh).toBeGreaterThanOrEqual(taxLow);
        expect(taxHigh - taxLow).toBeLessThanOrEqual(3700 * (high - low));
        expect(Number.isSafeInteger(taxHigh)).toBe(true);
      }),
    );
  });
});

describe('annualFederalTaxableIncome', () => {
  it('is 0 when wages are below the standard deduction (G7, EC-2)', () => {
    const { input } = goldenCase('G7');
    const { standardDeduction } = taxYear2026.federal.single;
    expect(annualFederalTaxableIncome(input.earners, standardDeduction)).toBe(0);
  });

  it('sums both Earners and subtracts the joint standard deduction (G3)', () => {
    const { input } = goldenCase('G3');
    const { standardDeduction } = taxYear2026.federal['married-filing-jointly'];
    expect(annualFederalTaxableIncome(input.earners, standardDeduction)).toBe(23_180_000);
  });

  it('subtracts both retirement and cafeteria PreTaxDeductions (G2, AC-4)', () => {
    const { input } = goldenCase('G2');
    const { standardDeduction } = taxYear2026.federal.single;
    // 12 × (800,000 − 50,000 − 20,000) − 1,610,000
    expect(annualFederalTaxableIncome(input.earners, standardDeduction)).toBe(7_150_000);
  });

  it('is never negative', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000_000 }),
        fc.integer({ min: 0, max: 10_000_000 }),
        (gross, standardDeduction) => {
          const earner = TaxInputSchema.parse({
            filingStatus: 'single',
            earners: [
              { grossMonthlyIncome: gross, preTaxDeductions: { retirement: 0, cafeteria: 0 } },
            ],
            stateTaxRateBps: 0,
          }).earners;
          expect(
            annualFederalTaxableIncome(earner, cents(standardDeduction)),
          ).toBeGreaterThanOrEqual(0);
        },
      ),
    );
  });
});
