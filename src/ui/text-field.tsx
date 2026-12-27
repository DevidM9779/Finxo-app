import type { ComponentProps } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';

import { Field, type FieldText } from '@/ui/field';
import { Input } from '@/ui/input';

/** A labeled line of text for React Hook Form, with an optional hint and its error message. */
export function TextField({
  registration,
  placeholder,
  inputMode,
  ...text
}: FieldText & {
  registration: UseFormRegisterReturn;
  placeholder?: string | undefined;
  inputMode?: ComponentProps<'input'>['inputMode'];
}) {
  return (
    <Field {...text}>
      {(control) => (
        <Input
          autoComplete="off"
          placeholder={placeholder}
          inputMode={inputMode}
          {...control}
          {...registration}
        />
      )}
    </Field>
  );
}
