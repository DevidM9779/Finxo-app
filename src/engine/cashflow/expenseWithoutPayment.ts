import { cents, subtractCents, type Cents } from '@/engine/money';

/**
 * What is left of an Expense once a payment is taken out of it, never below 0 (spec 006). For a
 * mortgage payment that the user had already counted as housing.
 */
export function expenseWithoutPayment(amount: Cents, payment: Cents): Cents {
  return payment >= amount ? cents(0) : subtractCents(amount, payment);
}
