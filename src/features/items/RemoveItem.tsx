import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import type { ItemList } from '@/db/putInProfile';
import { choiceInput } from '@/features/items/inputs';
import { removalEffects, removeItem, type LinkedAccounts } from '@/features/items/removalEffects';
import { TaxOverridesNote } from '@/features/items/TaxOverridesNote';
import { useSaveItem } from '@/features/items/useSaveItem';
import type { FinancialProfile } from '@/schemas/profile';
import { Button } from '@/ui/button';
import { ChoiceField } from '@/ui/choice-field';

/** The item that a form can remove, and what to do once it is gone. */
export interface Removal {
  profile: FinancialProfile;
  list: ItemList;
  item: { id: string; name: string };
  onRemoved: () => void;
}

const listNames = new Intl.ListFormat('en-US', { type: 'conjunction' });

const chosenInput = choiceInput(z.enum(['remove', 'move']));
/** Without linked Accounts there is no question, and so no answer. */
const notAskedInput = z.string().transform(() => null);

/** Asks before an item is removed, and names everything else that changes (AC-15 to AC-17). */
export function RemoveItem({
  profile,
  list,
  item,
  onRemoved,
  onKeep,
}: Removal & { onKeep: () => void }) {
  const linkedAccountsOf = ({ accounts }: FinancialProfile) =>
    list === 'earners' ? accounts.filter(({ earnerId }) => earnerId === item.id) : [];
  const linkedAccounts = linkedAccountsOf(profile);
  const needsChoice = linkedAccounts.length > 0;
  const form = useForm<{ accounts: string }, unknown, { accounts: LinkedAccounts | null }>({
    resolver: zodResolver(z.object({ accounts: needsChoice ? chosenInput : notAskedInput })),
    defaultValues: { accounts: '' },
  });
  const { problem, isSubmitting, onSubmit } = useSaveItem(
    form,
    (current, { accounts }) => {
      if (accounts === null && linkedAccountsOf(current).length > 0) {
        // Another tab has just linked one. The question appears in a moment, with this refusal.
        throw new Error('The user has not chosen what happens to the linked accounts.');
      }
      return removeItem(current, list, item.id, accounts ?? undefined);
    },
    onRemoved,
  );
  const chosen = useWatch({ control: form.control, name: 'accounts' });

  return (
    <div className="flex flex-col gap-4">
      {needsChoice ? (
        <ChoiceField
          legend="Accounts funded from this paycheck"
          options={accountOptions(profile, item.id, linkedAccounts)}
          registration={form.register('accounts')}
          error={form.formState.errors.accounts}
        />
      ) : null}
      {removalEffects(profile, list, item.id, chosen === 'remove' ? 'remove' : 'move').map(
        (effect) => (
          <p key={effect} className="text-sm wrap-anywhere">
            {effect}
          </p>
        ),
      )}
      {list === 'earners' ? <TaxOverridesNote assumptions={profile.assumptions} /> : null}
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      <Button disabled={isSubmitting} onClick={onSubmit}>
        Remove
      </Button>
      <Button autoFocus variant="secondary" onClick={onKeep}>
        Keep
      </Button>
    </div>
  );
}

function accountOptions(
  { earners }: FinancialProfile,
  removedId: string,
  linkedAccounts: readonly { name: string }[],
) {
  const names = listNames.format(linkedAccounts.map(({ name }) => name));
  const other = earners.find(({ id }) => id !== removedId)?.name ?? '';
  // Quick start calls the first Earner "You".
  const pay = other === 'You' ? 'your pay' : `${other}'s pay`;
  return [
    { value: 'remove', label: `Remove ${names} too` },
    {
      value: 'move',
      label: `Move ${names} to ${other}`,
      hint: `Any employer match is then estimated from ${pay}.`,
    },
  ];
}
