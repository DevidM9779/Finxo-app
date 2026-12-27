import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { addItem, replaceItem } from '@/db/putInProfile';
import { equity } from '@/engine/equity';
import { ItemFormFrame } from '@/features/items/ItemFormFrame';
import {
  assetFormSchema,
  assetFormValues,
  type AssetFormValues,
} from '@/features/items/simpleForms';
import { useSaveItem, type ItemFormProps } from '@/features/items/useSaveItem';
import { dollarInput } from '@/lib/dollarInput';
import { formatCents } from '@/lib/format';
import { formatMonth } from '@/lib/startMonth';
import { NonNegativeCentsSchema } from '@/schemas/money';
import type { Asset } from '@/schemas/profileItems';
import { DollarField } from '@/ui/dollar-field';
import { SelectField } from '@/ui/select-field';
import { TextField } from '@/ui/text-field';

/** A market value that Save would accept. `dollarInput` alone also reads negative amounts. */
const marketValueInput = dollarInput.pipe(NonNegativeCentsSchema);

/** Adds or edits an Asset. */
export function AssetForm({ item, profile, onClose, onSaved }: ItemFormProps<Asset>) {
  const [id] = useState(() => item?.id ?? crypto.randomUUID());
  const form = useForm<AssetFormValues, unknown, Asset>({
    resolver: zodResolver(assetFormSchema(id)),
    defaultValues: assetFormValues(item),
  });
  const { register, control, formState } = form;
  const { errors } = formState;
  const frame = useSaveItem(
    form,
    (current, asset) =>
      item ? replaceItem(current, 'assets', asset) : addItem(current, 'assets', asset),
    onSaved,
  );

  // A Debt finances one Asset at most, so one that is linked elsewhere isn't offered (EC-18).
  const debts = profile.debts.filter(
    (debt) => !profile.assets.some((asset) => asset.debtId === debt.id && asset.id !== item?.id),
  );
  const [typedValue, debtId] = useWatch({ control, name: ['marketValue', 'debtId'] });
  const marketValue = marketValueInput.safeParse(typedValue);
  return (
    <ItemFormFrame
      title={item ? `Edit ${item.name}` : 'Add asset'}
      onClose={onClose}
      removal={item ? { profile, list: 'assets', item, onRemoved: onSaved } : undefined}
      balancesFrom={profile.startMonth}
      {...frame}
    >
      <TextField label="Name" registration={register('name')} error={errors.name} />
      <DollarField
        label={`Market value in ${formatMonth(profile.startMonth)}`}
        hint="What it could sell for today, not what you paid."
        registration={register('marketValue')}
        error={errors.marketValue}
      />
      {debts.length > 0 ? (
        <SelectField
          label="Linked debt"
          hint="The loan that paid for it. Equity is the market value minus what you still owe."
          options={[
            { value: '', label: 'None' },
            ...debts.map((debt) => ({
              value: debt.id,
              label: `${debt.name} (${formatCents(debt.balance)})`,
            })),
          ]}
          registration={register('debtId')}
          error={errors.debtId}
        />
      ) : null}
      {debtId !== '' && marketValue.success ? (
        <p className="text-sm">
          Equity{' '}
          {formatCents(equity({ id, name: '', marketValue: marketValue.data, debtId }, debts))}
        </p>
      ) : null}
    </ItemFormFrame>
  );
}
