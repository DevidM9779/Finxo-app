import { useEffect } from 'react';

import { AccountForm } from '@/features/items/AccountForm';
import { AssetForm } from '@/features/items/AssetForm';
import { BalancesForm } from '@/features/items/BalancesForm';
import { DebtForm } from '@/features/items/DebtForm';
import { EarnerForm } from '@/features/items/EarnerForm';
import { ExpenseForm } from '@/features/items/ExpenseForm';
import { useItemsStore } from '@/features/items/itemsStore';
import { OtherIncomeForm } from '@/features/items/OtherIncomeForm';
import type { FinancialProfile } from '@/schemas/profile';

/**
 * The open item sheet, if there is one. Every screen with buttons that open one renders this, and
 * gets `onSaved` after a Save has closed it.
 */
export function ItemSheets({
  profile,
  onSaved,
}: {
  profile: FinancialProfile;
  onSaved: () => void;
}) {
  const sheet = useItemsStore((state) => state.sheet);
  const close = useItemsStore((state) => state.close);

  const isGone =
    sheet?.kind === 'edit' && !profile[sheet.list].some((item) => item.id === sheet.id);
  useEffect(() => {
    // The item was removed, for example in another tab. Without this, its form would open again by
    // itself if the item came back (EC-12).
    if (isGone) {
      close();
    }
  }, [isGone, close]);
  // The store outlives the screen, so leaving the screen has to close the sheet.
  useEffect(() => close, [close]);

  if (!sheet || isGone) {
    return null;
  }
  const editedId = sheet.kind === 'edit' ? sheet.id : null;
  const edited = <Item extends { id: string }>(items: readonly Item[]) =>
    items.find(({ id }) => id === editedId);
  const shared = {
    profile,
    onClose: close,
    onSaved: () => {
      close();
      onSaved();
    },
  };
  if (sheet.kind === 'balances') {
    return <BalancesForm {...shared} />;
  }
  switch (sheet.list) {
    case 'earners':
      return <EarnerForm item={edited(profile.earners)} {...shared} />;
    case 'otherIncomes':
      return <OtherIncomeForm item={edited(profile.otherIncomes)} {...shared} />;
    case 'expenses':
      return (
        <ExpenseForm
          item={edited(profile.expenses)}
          category={sheet.kind === 'add' ? sheet.category : undefined}
          {...shared}
        />
      );
    case 'debts':
      return <DebtForm item={edited(profile.debts)} {...shared} />;
    case 'accounts':
      return <AccountForm item={edited(profile.accounts)} {...shared} />;
    case 'assets':
      return <AssetForm item={edited(profile.assets)} {...shared} />;
  }
}
