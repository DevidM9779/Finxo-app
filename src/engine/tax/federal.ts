import { addCents, cents, type Cents } from '@/engine/money';
import type { Earner, FederalSchedule } from '@/schemas/tax';

import { addExact, mulExact } from './exactMath';

/** Months per tax year: monthly amounts are annualized ×12 (ADR 0017). */
export const MONTHS_PER_YEAR = 12;

/**
 * Annual income-tax wages (federal and state): Σ 12 × (gross − retirement − cafeteria) over
 * every Earner. Both PreTaxDeduction kinds lower income tax.
 */
export function annualIncomeTaxWages(earners: readonly Earner[]): Cents {
  return earners.reduce((total, { grossMonthlyIncome, preTaxDeductions }) => {
    const monthly = grossMonthlyIncome - preTaxDeductions.retirement - preTaxDeductions.cafeteria;
    return addCents(total, cents(mulExact(monthly, MONTHS_PER_YEAR)));
  }, cents(0));
}

/** Annual federal taxable income: income-tax wages minus the standard deduction, never below 0. */
export function annualFederalTaxableIncome(
  earners: readonly Earner[],
  standardDeduction: Cents,
): Cents {
  return cents(Math.max(0, annualIncomeTaxWages(earners) - standardDeduction));
}

/**
 * Exact annual federal income tax in cent·bps (Cents × bps; divide by 10,000 for Cents).
 * Each bracket taxes the part of `taxableIncome` between the previous limit and its own `upTo`.
 * Integer math only: no rounding here (the single rounding point is in `estimateTaxes`).
 */
export function annualFederalIncomeTaxCentBps(
  taxableIncome: Cents,
  brackets: FederalSchedule['brackets'],
): number {
  let tax = 0;
  let lower = 0;
  for (const { upTo, rateBps } of brackets) {
    if (taxableIncome <= lower) {
      break;
    }
    const top = upTo === null ? taxableIncome : Math.min(taxableIncome, upTo);
    tax = addExact(tax, mulExact(top - lower, rateBps));
    if (upTo === null) {
      break;
    }
    lower = upTo;
  }
  return tax;
}
