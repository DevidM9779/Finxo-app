import { addCents, cents, type Cents } from '@/engine/money';
import type { Debt, DebtSimulationInput, ExtraPayment } from '@/schemas/debt';
import type { GrowthSimulationInput } from '@/schemas/growth';
import type { FinancialProfile } from '@/schemas/profile';
import { preTaxKind, type ProfileDebt, type ProfileEarner } from '@/schemas/profileItems';
import type { PreTaxDeductions, TaxInput } from '@/schemas/tax';

/**
 * Turns a FinancialProfile into the inputs of the tax, growth and debt engines (spec 004, ADR 0020),
 * with the profile's own amounts: a Scenario applies its Changes first (`scenario/timeline`).
 *
 * Pure: the profile must already be parsed by `FinancialProfileSchema`, and it is never changed.
 * Amounts are copied or added, never rounded.
 */

/**
 * An Earner's PreTaxDeductions, derived from the Accounts their paycheck funds: 401(k)
 * contributions are `retirement`. Payroll HSA contributions and benefit premiums are `cafeteria`.
 */
function derivePreTaxDeductions(
  { id, benefitPremiums }: ProfileEarner,
  accounts: FinancialProfile['accounts'],
): PreTaxDeductions {
  const contributionsOf = (kind: 'retirement' | 'cafeteria', start: Cents): Cents =>
    accounts
      .filter((account) => account.earnerId === id && preTaxKind(account) === kind)
      .reduce((total, { monthlyContribution }) => addCents(total, monthlyContribution), start);
  return {
    retirement: contributionsOf('retirement', cents(0)),
    cafeteria: contributionsOf('cafeteria', benefitPremiums),
  };
}

/** The household's TaxInput, with every Earner's PreTaxDeductions derived from the Accounts. */
export function toTaxInput({ earners, accounts, assumptions }: FinancialProfile): TaxInput {
  return {
    filingStatus: assumptions.filingStatus,
    earners: earners.map((earner) => ({
      grossMonthlyIncome: earner.grossMonthlyIncome,
      preTaxDeductions: derivePreTaxDeductions(earner, accounts),
    })),
    stateTaxRateBps: assumptions.stateTaxRateBps,
    overrides: assumptions.taxOverrides,
  };
}

/**
 * The growth engine's input: every Account, in profile order, or `null` when there is none.
 * An Account with an EmployerMatch also gets the gross pay of the Earner who funds it.
 */
export function toGrowthInput(
  { earners, accounts, assumptions }: FinancialProfile,
  { horizonPeriods, seed }: { horizonPeriods: number; seed: number },
): GrowthSimulationInput | null {
  if (accounts.length === 0) {
    return null;
  }
  const { inflationBps, contributionGrowthBps, runs, blockYears } = assumptions;
  return {
    accounts: accounts.map(
      ({ type, balance, monthlyContribution, allocation, employerMatch, earnerId }) => ({
        account: {
          type,
          balance,
          monthlyContribution,
          allocation,
          ...(employerMatch && { employerMatch }),
        },
        ...(employerMatch && {
          grossMonthlyIncome: earners.find(({ id }) => id === earnerId)?.grossMonthlyIncome,
        }),
      }),
    ),
    horizonPeriods,
    assumptions: {
      inflationBps,
      ...(contributionGrowthBps !== undefined && { contributionGrowthBps }),
      runs,
      blockYears,
    },
    seed,
  };
}

/** The Debt as the debt engine knows it, without the profile's id and name. */
function toDebt(debt: ProfileDebt): Debt {
  const { balance, aprBps } = debt;
  switch (debt.form) {
    case 'revolving':
      return { form: debt.form, balance, aprBps, paymentPlan: debt.paymentPlan };
    case 'amortized':
      return {
        form: debt.form,
        loanType: debt.loanType,
        balance,
        aprBps,
        paymentTerms: debt.paymentTerms,
      };
  }
}

/** The debt engine's input for one Debt, with a Scenario's ExtraPayments on it, if any. */
export function toDebtInput(
  debt: ProfileDebt,
  horizonPeriods: number,
  extraPayments: readonly ExtraPayment[] = [],
): DebtSimulationInput {
  return { debt: toDebt(debt), extraPayments: [...extraPayments], horizonPeriods };
}
