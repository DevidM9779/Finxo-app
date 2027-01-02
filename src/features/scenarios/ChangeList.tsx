import { useId, useState } from 'react';

import { removeAllChanges } from '@/db/changeScenario';
import { changeRows } from '@/features/scenarios/changeRows';
import { useScenarioStore, type OpenChangeForm } from '@/features/scenarios/scenarioStore';
import { saveEdit } from '@/lib/saveEdit';
import { LIST_CAPS, type FinancialProfile } from '@/schemas/profile';
import { MAX_CHANGES } from '@/schemas/scenario';
import { Button } from '@/ui/button';
import { Sheet } from '@/ui/sheet';

/** The buttons that add a Change. One is missing when there is nothing it could apply to (AC-13). */
function addButtons({ debts, expenses, accounts }: FinancialProfile) {
  const buttons: { label: string; form: OpenChangeForm; isShown: boolean }[] = [
    {
      label: 'Pay extra on a debt',
      form: { kind: 'add', change: 'extra-payment' },
      isShown: debts.some(({ balance }) => balance > 0),
    },
    {
      label: 'Change an expense',
      form: { kind: 'add', change: 'expense-amount' },
      isShown: expenses.length > 0,
    },
    {
      label: 'Change a contribution',
      form: { kind: 'add', change: 'contribution-amount' },
      isShown: accounts.length > 0,
    },
    {
      label: 'Add an account',
      form: { kind: 'add-account' },
      isShown: accounts.length < LIST_CAPS.accounts,
    },
  ];
  return buttons.filter(({ isShown }) => isShown);
}

/** The Changes of the Scenario, with the buttons to add, edit and remove them. */
export function ChangeList({
  profile,
  horizonPeriods,
}: {
  profile: FinancialProfile;
  horizonPeriods: number | undefined;
}) {
  const headingId = useId();
  const open = useScenarioStore((state) => state.open);
  const [isAsking, setIsAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const rows = changeRows(profile, horizonPeriods);
  const isFull = rows.length >= MAX_CHANGES;

  const removeAll = async () => {
    const reason = await saveEdit(removeAllChanges);
    setProblem(reason);
    if (reason === null) {
      setIsAsking(false);
    }
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="text-sm font-medium text-muted-foreground">
        Your changes
      </h3>
      {rows.length > 0 ? (
        <ul className="divide-y divide-border">
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                className="flex min-h-11 w-full flex-col rounded-md py-2 text-left wrap-anywhere outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onClick={() => {
                  open({ kind: 'edit', id: row.id });
                }}
              >
                {/* The spaces keep the lines apart in the button's name. */}
                <span>{row.name}</span>{' '}
                <span className="text-sm text-muted-foreground tabular-nums">{row.detail}</span>
                {row.note === null ? null : (
                  <>
                    {' '}
                    <span className="text-sm">{row.note}</span>
                  </>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>No changes yet. Add one to see how it could play out.</p>
      )}
      {isFull ? (
        <p className="text-sm text-muted-foreground">
          You&apos;ve reached the limit of {MAX_CHANGES} changes.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {addButtons(profile).map(({ label, form }) => (
            <Button
              key={label}
              variant="secondary"
              onClick={() => {
                open(form);
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
      {rows.length > 0 ? (
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => {
            setProblem(null);
            setIsAsking(true);
          }}
        >
          Remove all changes
        </Button>
      ) : null}
      {isAsking ? (
        <Sheet
          title="Remove all changes?"
          onClose={() => {
            setIsAsking(false);
          }}
        >
          <p>Your numbers stay as they are.</p>
          {problem ? (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          ) : null}
          <Button onClick={() => void removeAll()}>Remove</Button>
          <Button
            autoFocus
            variant="secondary"
            onClick={() => {
              setIsAsking(false);
            }}
          >
            Keep
          </Button>
        </Sheet>
      ) : null}
    </section>
  );
}
