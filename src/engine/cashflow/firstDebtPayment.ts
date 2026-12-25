import { minimumPayment } from '@/engine/loans/minimumPayment';
import { simulateDebt } from '@/engine/loans/simulateDebt';
import { cents, type Cents } from '@/engine/money';
import { toDebtInput } from '@/engine/profileInputs';
import type { ProfileDebt } from '@/schemas/profileItems';

/** What one Debt costs in Period 0. */
export interface FirstDebtPayment {
  /** The full regular payment, including the interest. */
  payment: Cents;
  interest: Cents;
  /** Only a `revolving` Debt has a MinimumPayment. */
  minimumPayment?: Cents;
}

/**
 * A Debt's regular payment in Period 0: row 0 of its DebtSchedule (spec 005, ADR 0021). Every
 * payment rule stays in `engine/loans`. Nothing is owed on a balance of 0, so every amount is 0.
 */
export function firstDebtPayment(debt: ProfileDebt): FirstDebtPayment {
  const [firstRow] = simulateDebt(toDebtInput(debt, 1)).rows;
  const payment = firstRow?.payment ?? cents(0);
  const interest = firstRow?.interest ?? cents(0);
  return debt.form === 'revolving'
    ? { payment, interest, minimumPayment: minimumPayment(debt.balance, interest) }
    : { payment, interest };
}
