import { simulateDebt } from '@/engine/loans/simulateDebt';
import { toDebtInput } from '@/engine/profileInputs';
import { MAX_HORIZON_PERIODS } from '@/schemas/period';
import type { ProfileDebt } from '@/schemas/profileItems';

/**
 * A Debt `periods` months later (spec 006, ADR 0022). A loan's balance is an estimate: what is left
 * after that many regular payments, at most 600 (EC-22). A Period's payment is made at its end
 * (ADR 0018), so the end of Period N − 1 is the start of Period N, the new Period 0.
 *
 * A card stays as it is, because spending on it can't be known. `periods` is 0 or more.
 */
export function moveDebt(debt: ProfileDebt, periods: number): ProfileDebt {
  if (debt.form === 'revolving') {
    return debt;
  }
  const { rows } = simulateDebt(toDebtInput(debt, Math.min(periods, MAX_HORIZON_PERIODS)));
  const { paymentTerms } = debt;
  return {
    ...debt,
    balance: rows.at(-1)?.endBalance ?? debt.balance,
    paymentTerms:
      paymentTerms.kind === 'term'
        ? {
            kind: 'term',
            // The schema needs at least one month, also for a loan that is paid off (EC-20).
            remainingTermMonths: Math.max(1, paymentTerms.remainingTermMonths - periods),
          }
        : paymentTerms,
  };
}
