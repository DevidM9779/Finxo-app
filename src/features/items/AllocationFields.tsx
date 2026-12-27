import type { Control, FieldErrors, UseFormRegister } from 'react-hook-form';
import { useWatch } from 'react-hook-form';

import {
  ALLOCATION_CHOICES,
  allocationTotalBps,
  PERCENTAGES,
  type AccountFormValues,
} from '@/features/items/accountFormSchema';
import { bpsToPercentString } from '@/lib/percent';
import type { ProfileAccount } from '@/schemas/profileItems';
import { ChoiceField } from '@/ui/choice-field';
import { PercentField } from '@/ui/percent-field';

const OPTIONS = [
  ...ALLOCATION_CHOICES.map(({ value, label }) => ({ value, label })),
  { value: PERCENTAGES, label: 'Enter percentages' },
];

/** How the Account is invested: one of a few plain descriptions, or exact percentages (AC-9). */
export function AllocationFields({
  control,
  register,
  errors,
  onChoose,
}: {
  control: Control<AccountFormValues, unknown, ProfileAccount>;
  register: UseFormRegister<AccountFormValues>;
  errors: FieldErrors<AccountFormValues>;
  /** Called when the user picks a choice. */
  onChoose: () => void;
}) {
  const [allocation, stocks, bonds, cash] = useWatch({
    control,
    name: ['allocation', 'stocks', 'bonds', 'cash'],
  });
  // The three percentages share one message, so a change in any of them has to update it (EC-6).
  const share = { deps: ['allocation' as const] };
  return (
    <>
      <ChoiceField
        legend="How is it invested now?"
        hint="Your statement or your plan's website shows the mix."
        options={OPTIONS}
        registration={register('allocation', { onChange: onChoose })}
        error={errors.allocation}
      />
      {allocation === PERCENTAGES ? (
        <div className="flex flex-col gap-3">
          <PercentField
            label="Stocks"
            registration={register('stocks', share)}
            error={errors.stocks}
          />
          <PercentField
            label="Bonds"
            registration={register('bonds', share)}
            error={errors.bonds}
          />
          <PercentField label="Cash" registration={register('cash', share)} error={errors.cash} />
          <p className="text-sm">
            Total: {bpsToPercentString(allocationTotalBps({ stocks, bonds, cash }))}%
          </p>
        </div>
      ) : null}
    </>
  );
}
