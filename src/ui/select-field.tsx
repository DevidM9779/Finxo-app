import type { UseFormRegisterReturn } from 'react-hook-form';

import { Field, type FieldText } from '@/ui/field';
import { Select } from '@/ui/select';

/** A labeled select for React Hook Form, with an optional hint and its error message. */
export function SelectField({
  registration,
  options,
  placeholder,
  ...text
}: FieldText & {
  registration: UseFormRegisterReturn;
  options: readonly { value: string; label: string }[];
  /** Shown while the value is empty. It can't be chosen. */
  placeholder?: string | undefined;
}) {
  return (
    <Field {...text}>
      {(control) => (
        <Select {...control} {...registration}>
          {placeholder === undefined ? null : (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {options.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}
