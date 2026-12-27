import { cents, subtractCents, type Cents } from '@/engine/money';
import type { Asset, ProfileDebt } from '@/schemas/profileItems';

/**
 * An Asset's Equity: its market value minus the balance of its linked Debt (spec 006). Negative when
 * more is owed than the Asset is worth. Without a link, it is the market value.
 */
export function equity(asset: Asset, debts: readonly ProfileDebt[]): Cents {
  const linked = debts.find(({ id }) => id === asset.debtId);
  return subtractCents(asset.marketValue, linked?.balance ?? cents(0));
}
