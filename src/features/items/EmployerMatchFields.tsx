import { useId, useRef } from 'react';
import { flushSync } from 'react-dom';
import type {
  Control,
  FieldError,
  FieldErrors,
  UseFormRegister,
  UseFormRegisterReturn,
} from 'react-hook-form';
import { useFieldArray, useWatch } from 'react-hook-form';

import type { AccountFormValues } from '@/features/items/accountFormSchema';
import type { ProfileAccount } from '@/schemas/profileItems';
import { Button } from '@/ui/button';
import { ChoiceField } from '@/ui/choice-field';
import { Input } from '@/ui/input';

/** The form fields of each tier. An EmployerMatch has at most 3 (`EmployerMatchSchema`). */
const TIER_FIELDS = [
  { matchRate: 'tiers.0.matchRate', payShare: 'tiers.0.payShare' },
  { matchRate: 'tiers.1.matchRate', payShare: 'tiers.1.payShare' },
  { matchRate: 'tiers.2.matchRate', payShare: 'tiers.2.payShare' },
] as const;

const OPTIONS = [
  { value: 'none', label: 'No match' },
  { value: 'tiers', label: 'My employer adds money' },
];

/** The EmployerMatch of a 401(k): none, or 1 to 3 tiers that read as sentences (EC-7). */
export function EmployerMatchFields({
  control,
  register,
  errors,
}: {
  control: Control<AccountFormValues, unknown, ProfileAccount>;
  register: UseFormRegister<AccountFormValues>;
  errors: FieldErrors<AccountFormValues>;
}) {
  const employerMatch = useWatch({ control, name: 'employerMatch' });
  const { fields, append, remove } = useFieldArray({ control, name: 'tiers' });
  const addButton = useRef<HTMLButtonElement>(null);
  const problem = errors.tiers?.root?.message ?? errors.tiers?.message;

  const removeTier = (index: number) => {
    // The tapped button goes away with its tier. The Add button is back once React has rendered.
    flushSync(() => {
      remove(index);
    });
    addButton.current?.focus();
  };

  return (
    <>
      <ChoiceField
        legend="Employer match"
        options={OPTIONS}
        registration={register('employerMatch')}
        error={errors.employerMatch}
      />
      {employerMatch === 'tiers' ? (
        <div className="flex flex-col gap-4">
          {TIER_FIELDS.map((names, index) => {
            const tier = fields[index];
            if (!tier) {
              return null;
            }
            const number = index + 1;
            const tierErrors = errors.tiers?.[index];
            const matchRate = (
              <TierInput
                label={`Tier ${String(number)} match rate`}
                registration={register(names.matchRate)}
                error={tierErrors?.matchRate}
              />
            );
            const payShare = (
              <TierInput
                label={`Tier ${String(number)} share of pay`}
                // The shares share one message, so a change in any of them has to update it.
                registration={register(names.payShare, { deps: ['tiers'] })}
                error={tierErrors?.payShare}
              />
            );
            return (
              <div key={tier.id} className="flex flex-col items-start gap-2">
                {index === 0 ? (
                  <div className="leading-[3.25rem]">
                    Your employer adds {matchRate}% of what you put in, up to {payShare}% of your
                    pay.
                  </div>
                ) : (
                  <div className="leading-[3.25rem]">
                    Then {matchRate}% on the next {payShare}% of your pay.
                  </div>
                )}
                {fields.length > 1 ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      removeTier(index);
                    }}
                  >
                    Remove tier {number}
                  </Button>
                ) : null}
              </div>
            );
          })}
          {problem ? (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          ) : null}
          {fields.length < TIER_FIELDS.length ? (
            <Button
              ref={addButton}
              variant="secondary"
              onClick={() => {
                append({ matchRate: '', payShare: '' });
              }}
            >
              Add another tier
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/** A percentage inside a sentence. Its message goes on a line of its own, right below it. */
function TierInput({
  label,
  registration,
  error,
}: {
  label: string;
  registration: UseFormRegisterReturn;
  error: FieldError | undefined;
}) {
  const errorId = useId();
  return (
    <>
      <Input
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="mr-1 inline-flex w-20 text-right"
        {...registration}
      />
      {error?.message ? (
        <span id={errorId} className="block text-sm leading-normal text-destructive">
          {error.message}
        </span>
      ) : null}
    </>
  );
}
