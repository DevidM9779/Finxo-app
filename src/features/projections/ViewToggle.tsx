import { useId } from 'react';

import type { DollarView } from '@/features/projections/chartPoints';
import { useProjectionStore } from '@/features/projections/projectionStore';

const VIEWS: readonly { value: DollarView; label: string; meaning: string }[] = [
  { value: 'todaysDollars', label: "Today's dollars", meaning: 'What the money could buy today.' },
  {
    value: 'nominal',
    label: 'Nominal',
    meaning: 'The actual dollar amounts in that year, when prices could be higher.',
  },
];

/** Today's dollars or Nominal, for every amount on the screen (AC-22). */
export function ViewToggle() {
  const view = useProjectionStore((state) => state.view);
  const setView = useProjectionStore((state) => state.setView);
  const name = useId();
  return (
    <fieldset className="flex min-w-0 flex-col">
      <legend className="sr-only">Show amounts in</legend>
      <div className="flex flex-wrap gap-x-6">
        {VIEWS.map(({ value, label }) => (
          <label key={value} className="flex min-h-11 items-center gap-2">
            <input
              type="radio"
              name={name}
              value={value}
              checked={view === value}
              onChange={() => {
                setView(value);
              }}
              className="size-5 shrink-0 accent-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
            {label}
          </label>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {VIEWS.find(({ value }) => value === view)?.meaning}
      </p>
    </fieldset>
  );
}
