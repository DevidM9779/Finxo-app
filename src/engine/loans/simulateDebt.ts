import { addCents, cents, subtractCents, type Cents } from '@/engine/money';
import type { Debt, DebtSchedule, DebtScheduleRow, DebtSimulationInput } from '@/schemas/debt';

import { extraPaymentsDue } from './extraPayments';
import { periodInterest } from './interest';
import { minimumPayment } from './minimumPayment';
import { scheduledPayment } from './scheduledPayment';

/** One Period's state, as the regular-payment rule sees it. */
interface PeriodState {
  period: number;
  startBalance: Cents;
  interest: Cents;
  owed: Cents;
}

/** A Debt's regular payment for one Period, before it is capped at what is owed. */
type RegularPaymentRule = (state: PeriodState) => Cents;

/** Builds the regular-payment rule for a Debt. A `term` loan's payment is derived once, here. */
function regularPaymentRule(debt: Debt): RegularPaymentRule {
  if (debt.form === 'revolving') {
    const plan = debt.paymentPlan;
    switch (plan.kind) {
      case 'minimum':
        // The MinimumPayment, recalculated every Period (AC-7).
        return ({ startBalance, interest }) => minimumPayment(startBalance, interest);
      case 'fixed':
        // A fixed amount, but never below that Period's MinimumPayment (AC-8, EC-6).
        return ({ startBalance, interest }) =>
          cents(Math.max(plan.monthlyPayment, minimumPayment(startBalance, interest)));
    }
  }
  const terms = debt.paymentTerms;
  switch (terms.kind) {
    case 'term': {
      const { remainingTermMonths } = terms;
      const scheduled = scheduledPayment(debt.balance, debt.aprBps, remainingTermMonths);
      // The final term Period pays everything still owed, absorbing leftover cents (AC-3).
      return ({ period, owed }) => (period === remainingTermMonths - 1 ? owed : scheduled);
    }
    case 'payment': {
      // A `payment` loan pays the statement amount until it covers what is owed (AC-5).
      const { monthlyPayment } = terms;
      return () => monthlyPayment;
    }
  }
}

/**
 * Simulates paying one Debt month by month and returns its DebtSchedule (spec 002, ADR 0018).
 * Pure and deterministic; `input` must already be parsed by `DebtSimulationInputSchema`.
 *
 * Each Period: interest accrues on the start-of-Period balance (rounded once), then the regular
 * payment is made at the end of the Period, capped at balance + interest, plus any ExtraPayments
 * due (no recast: the regular payment stays the same). The schedule stops at
 * payoff or after `horizonPeriods` rows; `periodsToPayoff` is `null` if the Debt is still owed.
 */
export function simulateDebt(input: DebtSimulationInput): DebtSchedule {
  const { debt, extraPayments, horizonPeriods } = input;
  const regularPayment = regularPaymentRule(debt);

  const rows: DebtScheduleRow[] = [];
  let balance = debt.balance;
  let cumulativeInterest = cents(0);
  let totalPaid = cents(0);

  for (let period = 0; period < horizonPeriods && balance > 0; period += 1) {
    const interest = periodInterest(balance, debt.aprBps);
    const owed = addCents(balance, interest);
    const regular = cents(
      Math.min(regularPayment({ period, startBalance: balance, interest, owed }), owed),
    );
    // ExtraPayments go to principal, capped at what is still owed; any excess is dropped (AC-12).
    const extra = cents(
      Math.min(extraPaymentsDue(period, extraPayments), subtractCents(owed, regular)),
    );
    const payment = addCents(regular, extra);
    const endBalance = subtractCents(owed, payment);
    cumulativeInterest = addCents(cumulativeInterest, interest);
    totalPaid = addCents(totalPaid, payment);
    rows.push({
      period,
      startBalance: balance,
      interest,
      scheduledPrincipal: subtractCents(regular, interest),
      extraPrincipal: extra,
      payment,
      endBalance,
      cumulativeInterest,
    });
    balance = endBalance;
  }

  return {
    rows,
    totalInterest: cumulativeInterest,
    totalPaid,
    periodsToPayoff: balance === 0 ? rows.length : null,
  };
}
