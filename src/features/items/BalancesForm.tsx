import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';

import { monthsBetween } from '@/engine/startMonth/monthsBetween';
import { moveStartMonth } from '@/engine/startMonth/moveStartMonth';
import {
  balancesFormSchema,
  balancesFormValues,
  loanHint,
  updateBalances,
  type Balances,
  type BalancesFormValues,
} from '@/features/items/balancesFormSchema';
import { ItemFormFrame } from '@/features/items/ItemFormFrame';
import { useSaveItem, type ItemFormProps } from '@/features/items/useSaveItem';
import { formatMonth, startMonthOf } from '@/lib/startMonth';
import type { FinancialProfile } from '@/schemas/profile';
import { DollarField } from '@/ui/dollar-field';
import { Sheet } from '@/ui/sheet';

const TITLE = 'Update your balances';

interface Update {
  /** The profile as it was when the form opened. */
  profile: FinancialProfile;
  /** The current month, which becomes the Start month. */
  to: string;
  /** `profile` in that month, with estimated loans. */
  moved: FinancialProfile;
}

/** The update to confirm, or `null` when a loan is too large for the engine (EC-9). */
function startUpdate(profile: FinancialProfile): Update | null {
  const to = startMonthOf(new Date());
  try {
    return { profile, to, moved: moveStartMonth(profile, to) };
  } catch (error) {
    if (error instanceof RangeError) {
      return null;
    }
    throw error;
  }
}

/**
 * Every balance and market value in one form. Saving it moves the Start month to the current month.
 * What it shows is fixed when it opens, also when another tab changes the profile (EC-25).
 */
export function BalancesForm({ profile, onClose, onSaved }: Omit<ItemFormProps<never>, 'item'>) {
  const [update] = useState(() => startUpdate(profile));
  return update ? (
    <UpdateForm update={update} onClose={onClose} onSaved={onSaved} />
  ) : (
    <Sheet title={TITLE} onClose={onClose}>
      <p>That amount is too large to estimate.</p>
    </Sheet>
  );
}

function UpdateForm({
  update: { profile, to, moved },
  onClose,
  onSaved,
}: {
  update: Update;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [resolver] = useState(() => zodResolver(balancesFormSchema(profile, to)));
  const form = useForm<BalancesFormValues, unknown, { balances: Balances }>({
    resolver,
    defaultValues: balancesFormValues(moved),
  });
  const frame = useSaveItem(
    form,
    (current, { balances }) => updateBalances(current, to, balances),
    onSaved,
  );

  const periods = monthsBetween(profile.startMonth, to);
  const groups: readonly { heading: string; items: readonly BalanceItem[] }[] = [
    {
      heading: 'Debts',
      items: profile.debts.map((debt, index) => {
        const later = moved.debts[index];
        return {
          id: debt.id,
          name: debt.name,
          hint: later && loanHint(debt, later, periods),
        };
      }),
    },
    { heading: 'Accounts', items: profile.accounts },
    { heading: 'Assets', items: profile.assets },
  ].filter(({ items }) => items.length > 0);

  const { register, formState } = form;
  return (
    <ItemFormFrame
      title={TITLE}
      saveLabel={`Save as ${formatMonth(to)}`}
      onClose={onClose}
      {...frame}
    >
      <p className="text-sm">
        From {formatMonth(profile.startMonth)} to {formatMonth(to)}. Pay, expenses and contributions
        stay the same.
      </p>
      {groups.length === 0 ? <p>You have no balances yet.</p> : null}
      {groups.map(({ heading, items }) => (
        <BalanceGroup key={heading} heading={heading}>
          {items.map(({ id, name, hint }) => (
            <DollarField
              key={id}
              label={name}
              hint={hint}
              registration={register(`balances.${id}`)}
              error={formState.errors.balances?.[id]}
            />
          ))}
        </BalanceGroup>
      ))}
    </ItemFormFrame>
  );
}

interface BalanceItem {
  id: string;
  name: string;
  hint?: string | undefined;
}

function BalanceGroup({ heading, children }: { heading: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <h3 id={headingId} className="text-sm font-medium text-muted-foreground">
        {heading}
      </h3>
      {children}
    </section>
  );
}
