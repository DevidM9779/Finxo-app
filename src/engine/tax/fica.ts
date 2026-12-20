import type { Earner, FilingStatus, TaxYearTable } from '@/schemas/tax';

import { addExact, mulExact } from './exactMath';
import { MONTHS_PER_YEAR } from './federal';

/**
 * An Earner's annual Social Security and Medicare wages: 12 × (gross − cafeteria).
 * Only `cafeteria` (Section 125) PreTaxDeductions lower FICA; `retirement` deferrals do not.
 */
function annualFicaWages({ grossMonthlyIncome, preTaxDeductions }: Earner): number {
  return mulExact(grossMonthlyIncome - preTaxDeductions.cafeteria, MONTHS_PER_YEAR);
}

/**
 * Exact annual Social Security in cent·bps: Σ per Earner of rate × min(FICA wages, wage base).
 * The wage base applies to each Earner separately (AC-5).
 */
export function annualSocialSecurityCentBps(
  earners: readonly Earner[],
  socialSecurity: TaxYearTable['socialSecurity'],
): number {
  return earners.reduce((total, earner) => {
    const taxedWages = Math.min(annualFicaWages(earner), socialSecurity.wageBase);
    return addExact(total, mulExact(taxedWages, socialSecurity.rateBps));
  }, 0);
}

/**
 * Exact annual Medicare in cent·bps: rate × W, plus the Additional Medicare rate on the part of W
 * above the FilingStatus threshold, where W is the household's combined FICA wages (AC-6).
 */
export function annualMedicareCentBps(
  earners: readonly Earner[],
  filingStatus: FilingStatus,
  medicare: TaxYearTable['medicare'],
): number {
  const wages = earners.reduce((total, earner) => addExact(total, annualFicaWages(earner)), 0);
  const excess = Math.max(0, wages - medicare.additionalThreshold[filingStatus]);
  return addExact(mulExact(wages, medicare.rateBps), mulExact(excess, medicare.additionalRateBps));
}
