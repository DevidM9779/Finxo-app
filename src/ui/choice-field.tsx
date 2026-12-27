import { useId } from 'react';
import type { FieldError, UseFormRegisterReturn } from 'react-hook-form';

export interface Choice {
  value: string;
  label: string;
  hint?: string | undefined;
}

/**
 * One choice out of a few, for React Hook Form: the browser's own radio buttons in a `<fieldset>`.
 * Nothing is selected while the value is empty. Each row is 44px tall and selects with a tap
 * anywhere on it.
 */
export function ChoiceField({
  legend,
  hint,
  options,
  registration,
  error,
}: {
  legend: string;
  hint?: string | undefined;
  options: readonly Choice[];
  registration: UseFormRegisterReturn;
  error?: FieldError | undefined;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error?.message && errorId].filter(Boolean).join(' ');
  return (
    // Browsers give a fieldset a minimum width that long labels could push off a small screen.
    <fieldset className="flex min-w-0 flex-col" aria-describedby={describedBy || undefined}>
      <legend className="text-base leading-none font-medium">{legend}</legend>
      {hint ? (
        <p id={hintId} className="mt-2 text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <div className="mt-1 flex flex-col">
        {options.map((option) => {
          const labelId = `${id}-${option.value}`;
          return (
            <label key={option.value} className="flex min-h-11 items-center gap-3 py-1.5">
              <input
                type="radio"
                value={option.value}
                className="size-5 shrink-0 accent-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                // The label holds the hint too, which describes the choice but isn't its name.
                aria-labelledby={labelId}
                aria-describedby={option.hint ? `${labelId}-hint` : undefined}
                {...registration}
              />
              <span className="flex min-w-0 flex-col wrap-anywhere">
                <span id={labelId}>{option.label}</span>
                {option.hint ? (
                  <span id={`${labelId}-hint`} className="text-sm text-muted-foreground">
                    {option.hint}
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
      {error?.message ? (
        <p id={errorId} className="mt-1 text-sm text-destructive">
          {error.message}
        </p>
      ) : null}
    </fieldset>
  );
}
