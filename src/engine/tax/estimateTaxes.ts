import { addCents, cents, roundCents, subtractCents, type Cents } from '@/engine/money';
import type {
  TaxComponent,
  TaxComponentEstimate,
  TaxEstimate,
  TaxInput,
  TaxYearTable,
} from '@/schemas/tax';

import { mulExact } from './exactMath';
import {
  annualFederalIncomeTaxCentBps,
  annualFederalTaxableIncome,
  annualIncomeTaxWages,
  MONTHS_PER_YEAR,
} from './federal';
import { annualMedicareCentBps, annualSocialSecurityCentBps } from './fica';

/** cent·bps per whole Cent: 10,000 bps = 100%. */
const BPS_PER_WHOLE = 10_000;

/** Divides an annual cent·bps amount into one month's fractional Cents. */
const CENT_BPS_PER_MONTHLY_CENT = BPS_PER_WHOLE * MONTHS_PER_YEAR;

/**
 * Estimates one household's monthly taxes and Take-home pay for the table's tax year
 * (spec 001, ADR 0013, ADR 0017). Pure and deterministic; `input` must already be parsed by
 * `TaxInputSchema`.
 *
 * Each component is computed exactly per year in integer cent·bps, then spread over the year
 * with one rounding: `roundCents(annual / 120,000)`. That is the only rounding point.
 * TaxOverrides replace their component as given. Take-home pay = gross − PreTaxDeductions − taxes,
 * in exact Cents. It may be negative (EC-9, EC-15).
 */
export function estimateTaxes(input: TaxInput, table: TaxYearTable): TaxEstimate {
  const { filingStatus, earners, stateTaxRateBps, overrides } = input;
  const schedule = table.federal[filingStatus];

  const annualCentBps: Record<TaxComponent, number> = {
    federal: annualFederalIncomeTaxCentBps(
      annualFederalTaxableIncome(earners, schedule.standardDeduction),
      schedule.brackets,
    ),
    socialSecurity: annualSocialSecurityCentBps(earners, table.socialSecurity),
    medicare: annualMedicareCentBps(earners, filingStatus, table.medicare),
    // Flat state rate on gross − all PreTaxDeductions, with no state deduction (AC-7).
    state: mulExact(annualIncomeTaxWages(earners), stateTaxRateBps),
  };

  // A TaxOverride replaces the estimate as given (AC-8); otherwise round once per component.
  const estimate = (component: TaxComponent): TaxComponentEstimate => {
    const override = overrides[component];
    if (override !== undefined) {
      return { amount: override, source: 'override' };
    }
    return {
      amount: roundCents(annualCentBps[component] / CENT_BPS_PER_MONTHLY_CENT),
      source: 'estimate',
    };
  };

  const components = {
    federal: estimate('federal'),
    socialSecurity: estimate('socialSecurity'),
    medicare: estimate('medicare'),
    state: estimate('state'),
  };

  const payAfterPreTax = earners.reduce(
    (total: Cents, { grossMonthlyIncome, preTaxDeductions }) =>
      addCents(
        total,
        subtractCents(
          subtractCents(grossMonthlyIncome, preTaxDeductions.retirement),
          preTaxDeductions.cafeteria,
        ),
      ),
    cents(0),
  );
  const takeHomePay = Object.values(components).reduce(
    (total, { amount }) => subtractCents(total, amount),
    payAfterPreTax,
  );

  return { taxYear: table.taxYear, components, takeHomePay };
}
