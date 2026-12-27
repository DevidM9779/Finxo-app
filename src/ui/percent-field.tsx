import type { UseFormRegisterReturn } from 'react-hook-form';

import { Field, type FieldText } from '@/ui/field';
import { Input } from '@/ui/input';

/** A labeled percentage for React Hook Form, with an optional hint and its error message. */
export function PercentField({
  registration,
  ...text
}: FieldText & { registration: UseFormRegisterReturn }) {
  return (
    <Field {...text}>
      {(control) => (
        <div className="relative">
          <Input
            inputMode="decimal"
            autoComplete="off"
            className="pr-8"
            {...control}
            {...registration}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground"
          >
            %
          </span>
        </div>
      )}
    </Field>
  );
}
