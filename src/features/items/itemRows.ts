import type { ItemList } from '@/db/putInProfile';
import { equity } from '@/engine/equity';
import type { Cents } from '@/engine/money';
import { formatCents } from '@/lib/format';
import {
  ACCOUNT_TYPE_NAMES,
  DEBT_TYPE_NAMES,
  debtTypeOf,
  EXPENSE_CATEGORY_NAMES,
} from '@/lib/itemNames';
import { bpsToPercentString } from '@/lib/percent';
import type { FinancialProfile } from '@/schemas/profile';

/** What "Your numbers" shows of one item. */
export interface ItemRow {
  id: string;
  name: string;
  /** The second line, if there is one. */
  detail: string | null;
  amount: string;
  /** True for an amount a month, false for a balance or a market value. */
  isMonthly: boolean;
}

/** The rows of one list of the profile, in stored order (AC-2). */
export function itemRows(profile: FinancialProfile, list: ItemList): ItemRow[] {
  switch (list) {
    case 'earners':
      return profile.earners.map((earner) =>
        monthlyRow(earner, 'Gross pay', earner.grossMonthlyIncome),
      );
    case 'otherIncomes':
      return profile.otherIncomes.map((income) =>
        monthlyRow(income, 'After tax', income.monthlyAmount),
      );
    case 'expenses':
      return profile.expenses.map((expense) =>
        monthlyRow(expense, EXPENSE_CATEGORY_NAMES[expense.category], expense.monthlyAmount),
      );
    case 'debts':
      return profile.debts.map((debt) =>
        balanceRow(
          debt,
          `${DEBT_TYPE_NAMES[debtTypeOf(debt)]} · ${bpsToPercentString(debt.aprBps)}% APR`,
          debt.balance,
        ),
      );
    case 'accounts':
      return profile.accounts.map((account) =>
        balanceRow(
          account,
          `${ACCOUNT_TYPE_NAMES[account.type]} · ${formatCents(account.monthlyContribution)} a month`,
          account.balance,
        ),
      );
    case 'assets':
      return profile.assets.map((asset) =>
        balanceRow(
          asset,
          asset.debtId === undefined ? null : `Equity ${formatCents(equity(asset, profile.debts))}`,
          asset.marketValue,
        ),
      );
  }
}

interface Item {
  id: string;
  name: string;
}

const monthlyRow = ({ id, name }: Item, detail: string, amount: Cents): ItemRow => ({
  id,
  name,
  detail,
  amount: formatCents(amount),
  isMonthly: true,
});

const balanceRow = ({ id, name }: Item, detail: string | null, amount: Cents): ItemRow => ({
  id,
  name,
  detail,
  amount: formatCents(amount),
  isMonthly: false,
});
