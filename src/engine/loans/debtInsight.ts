import { growthIndex } from '@/engine/growth/growthIndex';
import { addCents, cents, roundCents, type Cents } from '@/engine/money';
import type { Debt, ExtraPayment } from '@/schemas/debt';
import type { DebtInsight, DebtInsightInput, DebtPlan } from '@/schemas/debtInsight';
import { MAX_HORIZON_PERIODS } from '@/schemas/period';

import { simulateDebt } from './simulateDebt';

/** Payments are made at the end of the Period, so prices have risen for period + 1 months. */
const priceLevel = (inflationBps: number, period: number): number =>
  growthIndex(inflationBps, period + 1);

/**
 * One amount per Period, from Period 0, deflated to Today's dollars (ADR 0019). Each is rounded
 * once, from its Nominal amount.
 */
export function inTodaysDollars(amounts: readonly Cents[], inflationBps: number): Cents[] {
  return amounts.map((amount, period) => roundCents(amount / priceLevel(inflationBps, period)));
}

function debtPlan(
  debt: Debt,
  extraPayments: readonly ExtraPayment[],
  inflationBps: number,
): DebtPlan {
  const schedule = simulateDebt({
    debt,
    extraPayments: [...extraPayments],
    horizonPeriods: MAX_HORIZON_PERIODS,
  });
  const nominal = schedule.rows.map((row) => ({
    period: row.period,
    interest: row.interest,
    principal: row.scheduledPrincipal,
    extra: row.extraPrincipal,
    balance: row.endBalance,
  }));
  const todaysDollars = nominal.map(({ period, interest, principal, extra, balance }) => {
    const level = priceLevel(inflationBps, period);
    return {
      period,
      interest: roundCents(interest / level),
      principal: roundCents(principal / level),
      extra: roundCents(extra / level),
      balance: roundCents(balance / level),
    };
  });
  return {
    rows: { todaysDollars, nominal },
    totalInterest: {
      nominal: schedule.totalInterest,
      todaysDollars: todaysDollars.reduce((sum, { interest }) => addCents(sum, interest), cents(0)),
    },
    periodsToPayoff: schedule.periodsToPayoff,
    mostlyPrincipalFrom:
      nominal.find((row) => row.principal + row.extra > row.interest)?.period ?? null,
  };
}

/**
 * The DebtInsight of one Debt (AC-24 to AC-26): its regular payment, the MinimumPayment only for a
 * `revolving` Debt, and the same Debt with the ExtraPayments, all over 50 years. The totals are
 * those of the Projections. Pure and deterministic; `input` must already be parsed.
 */
export function debtInsight({ debt, extraPayments, inflationBps }: DebtInsightInput): DebtInsight {
  return {
    current: debtPlan(debt, [], inflationBps),
    minimum:
      debt.form === 'revolving'
        ? debtPlan({ ...debt, paymentPlan: { kind: 'minimum' } }, [], inflationBps)
        : null,
    withExtra: extraPayments.length > 0 ? debtPlan(debt, extraPayments, inflationBps) : null,
  };
}
