import { useEffect } from 'react';

import { AccountForm } from '@/features/items/AccountForm';
import { AmountChangeForm } from '@/features/scenarios/AmountChangeForm';
import { ExtraPaymentForm } from '@/features/scenarios/ExtraPaymentForm';
import { useScenarioStore } from '@/features/scenarios/scenarioStore';
import type { FinancialProfile } from '@/schemas/profile';

/**
 * The open form of a Change, if there is one. Every screen with buttons that open one renders this,
 * and gets `onSaved` after a Save has closed it.
 */
export function ChangeSheets({
  profile,
  onSaved,
}: {
  profile: FinancialProfile;
  onSaved: () => void;
}) {
  const open = useScenarioStore((state) => state.form);
  const close = useScenarioStore((state) => state.close);

  const changes = profile.scenarios[0]?.changes ?? [];
  const edited = open?.kind === 'edit' ? changes.find(({ id }) => id === open.id) : undefined;
  const isGone = open?.kind === 'edit' && !edited;
  useEffect(() => {
    // The Change was removed, for example in another tab (EC-20).
    if (isGone) {
      close();
    }
  }, [isGone, close]);
  // The store outlives the screen, so leaving the screen has to close the form.
  useEffect(() => close, [close]);

  const shared = {
    profile,
    onClose: close,
    onSaved: () => {
      close();
      onSaved();
    },
  };
  if (open?.kind === 'edit') {
    if (!edited) {
      return null;
    }
    return edited.kind === 'extra-payment' ? (
      <ExtraPaymentForm change={edited} {...shared} />
    ) : (
      <AmountChangeForm kind={edited.kind} change={edited} {...shared} />
    );
  }
  if (open?.kind === 'add-account') {
    return <AccountForm forScenario {...shared} />;
  }
  if (open?.kind !== 'add') {
    return null;
  }
  return open.change === 'extra-payment' ? (
    <ExtraPaymentForm debtId={open.targetId} {...shared} />
  ) : (
    <AmountChangeForm kind={open.change} targetId={open.targetId} first={open.first} {...shared} />
  );
}
