import type { FieldError, UseFormRegisterReturn } from 'react-hook-form';

import { formatMonth } from '@/lib/startMonth';
import { ChoiceField } from '@/ui/choice-field';
import { SelectField } from '@/ui/select-field';
import { TextField } from '@/ui/text-field';

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, index) => {
  const value = String(index + 1).padStart(2, '0');
  return { value, label: formatMonth(`2000-${value}`).split(' ')[0] ?? value };
});

/** A month and a year, side by side. The message for the pair appears at the year. */
export function MonthFields({
  name,
  month,
  year,
  error,
}: {
  /** "First" or "Last". */
  name: string;
  month: UseFormRegisterReturn;
  year: UseFormRegisterReturn;
  error: FieldError | undefined;
}) {
  return (
    <div className="flex flex-col gap-3">
      <SelectField
        label={`${name} month`}
        placeholder="Choose a month"
        options={MONTH_OPTIONS}
        registration={month}
      />
      <TextField label={`${name} year`} inputMode="numeric" registration={year} error={error} />
    </div>
  );
}

/** When a Change starts: in the Start month, or in a later one. */
export function StartFields({
  startMonth,
  isLater,
  start,
  month,
  year,
  error,
}: {
  /** The profile's Start month. */
  startMonth: string;
  /** True while "From a later month" is chosen. */
  isLater: boolean;
  start: UseFormRegisterReturn;
  month: UseFormRegisterReturn;
  year: UseFormRegisterReturn;
  error: FieldError | undefined;
}) {
  return (
    <>
      <ChoiceField
        legend="Start"
        options={[
          { value: 'now', label: `From the start (${formatMonth(startMonth)})` },
          { value: 'later', label: 'From a later month' },
        ]}
        registration={start}
      />
      {isLater ? <MonthFields name="First" month={month} year={year} error={error} /> : null}
    </>
  );
}
