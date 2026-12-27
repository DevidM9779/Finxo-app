import type { AccountType } from '@/schemas/account';
import type { FinancialProfile } from '@/schemas/profile';
import type { ProfileAccount } from '@/schemas/profileItems';

/** Only these can receive SpareCash: the other types have yearly limits (ADR 0023). */
export function isSpareCashType(type: AccountType): boolean {
  return type === 'savings' || type === 'brokerage';
}

/**
 * The SpareCashAccount: the chosen `savings` or `brokerage` Account, else the first `savings`
 * Account. `null` is the simulated cash savings pot.
 */
export function spareCashAccount({
  accounts,
  assumptions,
}: FinancialProfile): ProfileAccount | null {
  const chosen = accounts.find(({ id }) => id === assumptions.spareCashAccountId);
  if (chosen && isSpareCashType(chosen.type)) {
    return chosen;
  }
  return accounts.find(({ type }) => type === 'savings') ?? null;
}
