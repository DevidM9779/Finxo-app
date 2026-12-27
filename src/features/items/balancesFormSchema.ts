import { z } from 'zod';

import { centsToDollarString, type Cents } from '@/engine/money';
import { monthsBetween } from '@/engine/startMonth/monthsBetween';
import { moveStartMonth } from '@/engine/startMonth/moveStartMonth';
import { fieldReader } from '@/features/items/inputs';
import { dollarInput } from '@/lib/dollarInput';
import { MAX_HORIZON_PERIODS } from '@/schemas/period';
import type { FinancialProfile } from '@/schemas/profile';
import { ProfileDebtSchema, type ProfileDebt } from '@/schemas/profileItems';

/**
 * "Update your balances": one amount per Debt, Account and Asset, by the item's id. Saving it also
 * moves the Start month (ADR 0022).
 */
const BalancesFieldsSchema = z.object({ balances: z.record(z.string(), z.string()) });
export type BalancesFormValues = z.infer<typeof BalancesFieldsSchema>;

/** The confirmed balances and market values, by the item's id. */
export type Balances = Record<string, Cents>;

/** What the form starts with. `moved` is the profile in its new Start month, loans estimated. */
export function balancesFormValues({
  debts,
  accounts,
  assets,
}: FinancialProfile): BalancesFormValues {
  const amounts: [id: string, amount: Cents][] = [
    ...[...debts, ...accounts].map(({ id, balance }): [string, Cents] => [id, balance]),
    ...assets.map(({ id, marketValue }): [string, Cents] => [id, marketValue]),
  ];
  return {
    balances: Object.fromEntries(amounts.map(([id, amount]) => [id, centsToDollarString(amount)])),
  };
}

/** Checks the typed balances of `profile` for the Start month `to`. */
export function balancesFormSchema(profile: FinancialProfile, to: string) {
  const { debts, accounts, assets } = moveStartMonth(profile, to);
  const periods = monthsBetween(profile.startMonth, to);
  const ended = new Set(
    profile.debts.filter((debt) => hasEnded(debt, periods)).map((debt) => debt.id),
  );
  return BalancesFieldsSchema.transform((values, ctx): { balances: Balances } => {
    const { read } = fieldReader(ctx);
    const balances: Balances = {};
    for (const item of [...debts, ...accounts, ...assets]) {
      const field = `balances.${item.id}`;
      const balance = read(field, values.balances[item.id] ?? '', dollarInput);
      if (balance === undefined) {
        continue;
      }
      balances[item.id] = balance;
      if ('form' in item) {
        const problem = loanProblem({ ...item, balance }, ended.has(item.id));
        if (problem !== null) {
          ctx.addIssue({ code: 'custom', message: problem, path: field.split('.') });
        }
      }
    }
    return { balances };
  });
}

/** True when the last month of a loan with a `term` has passed (EC-20). */
const hasEnded = (debt: ProfileDebt, periods: number) =>
  debt.form === 'amortized' &&
  debt.paymentTerms.kind === 'term' &&
  debt.paymentTerms.remainingTermMonths <= periods;

/** Why a Debt can't have its new balance, or `null` (EC-20, EC-29). */
function loanProblem(debt: ProfileDebt, isEnded: boolean): string | null {
  if (isEnded && debt.balance > 0) {
    return "This loan's term has ended. Enter 0, or change its months left first.";
  }
  const parsed = ProfileDebtSchema.safeParse(debt);
  return parsed.success ? null : parsed.error.issues.map(({ message }) => message).join(' ');
}

/** What the form says about a loan's estimate. `moved` is the same Debt `periods` months later. */
export function loanHint(
  debt: ProfileDebt,
  moved: ProfileDebt,
  periods: number,
): string | undefined {
  if (moved.form !== 'amortized' || debt.balance === 0 || periods <= 0) {
    return undefined;
  }
  const exact = 'Your statement has the exact balance.';
  if (moved.balance === 0) {
    return `Estimated as paid off by now. ${exact}`;
  }
  const payments = Math.min(periods, MAX_HORIZON_PERIODS);
  const { paymentTerms } = moved;
  return [
    `Estimated after ${count(payments, 'payment')}. ${exact}`,
    ...(paymentTerms.kind === 'term'
      ? [`${count(paymentTerms.remainingTermMonths, 'month')} left after this update.`]
      : []),
  ].join(' ');
}

const count = (amount: number, word: string) =>
  `${String(amount)} ${word}${amount === 1 ? '' : 's'}`;

/**
 * Moves the Start month and stores the confirmed balances. `profile` is the one stored now: if its
 * Start month was already moved, terms and Changes don't move again (EC-25). An item without a
 * confirmed balance was added elsewhere in the meantime, and keeps its moved one.
 */
export function updateBalances(
  profile: FinancialProfile,
  to: string,
  balances: Balances,
): FinancialProfile {
  const moved = moveStartMonth(profile, to);
  return {
    ...moved,
    debts: moved.debts.map((debt) => ({ ...debt, balance: balances[debt.id] ?? debt.balance })),
    accounts: moved.accounts.map((account) => ({
      ...account,
      balance: balances[account.id] ?? account.balance,
    })),
    assets: moved.assets.map((asset) => ({
      ...asset,
      marketValue: balances[asset.id] ?? asset.marketValue,
    })),
  };
}
