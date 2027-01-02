import { useDeferredValue, useId, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';

import { putChange, removeChange } from '@/db/changeScenario';
import { debtInsight } from '@/engine/loans/debtInsight';
import { cents, centsToDollarString, type Cents } from '@/engine/money';
import { toDebtInput } from '@/engine/profileInputs';
import { extraPaymentsOf } from '@/engine/scenario/timeline';
import { addMonths } from '@/engine/startMonth/addMonths';
import { BalanceChart } from '@/features/debts/BalanceChart';
import { debtPoints } from '@/features/debts/debtPoints';
import { debtAssumptions, debtLines } from '@/features/debts/debtText';
import { extraAmount } from '@/features/debts/extraAmount';
import { ExtraField } from '@/features/debts/ExtraField';
import { PaymentsChart } from '@/features/debts/PaymentsChart';
import type { DollarView } from '@/features/projections/chartPoints';
import { PointsTable } from '@/features/projections/PointsTable';
import { TOO_LARGE_TEXT } from '@/features/projections/projectionText';
import { useProjectionStore } from '@/features/projections/projectionStore';
import { LINK_CLASS } from '@/features/projections/styles';
import { ViewToggle } from '@/features/projections/ViewToggle';
import { changeRows } from '@/features/scenarios/changeRows';
import { debtDifferenceText, duration } from '@/features/scenarios/comparisonText';
import { formatWholeDollars } from '@/lib/format';
import { bpsToPercentString } from '@/lib/percent';
import { saveEdit } from '@/lib/saveEdit';
import { formatMonth } from '@/lib/startMonth';
import { useStoredProfile } from '@/lib/useStoredProfile';
import type { DebtInsight, DebtPlan } from '@/schemas/debtInsight';
import { MAX_HORIZON_PERIODS } from '@/schemas/period';
import type { FinancialProfile } from '@/schemas/profile';
import type { ProfileDebt } from '@/schemas/profileItems';
import type { Change } from '@/schemas/scenario';
import { Button } from '@/ui/button';
import { UnreadableProfile } from '@/ui/unreadable-profile';

/** `/debt/:debtId`: "What this debt costs" (spec 008). */
export function DebtScreen() {
  const stored = useStoredProfile();
  const { debtId } = useParams();
  switch (stored.status) {
    case 'loading':
      return <p className="text-muted-foreground">Loading…</p>;
    case 'missing':
      return <Navigate to="/start" replace />;
    case 'invalid':
      return <UnreadableProfile />;
    case 'ready': {
      const debt = stored.profile.debts.find(({ id }) => id === debtId);
      return debt ? (
        <Debt key={debt.id} profile={stored.profile} debt={debt} />
      ) : (
        <Navigate to="/numbers" replace />
      );
    }
  }
}

function Debt({ profile, debt }: { profile: FinancialProfile; debt: ProfileDebt }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold wrap-anywhere">{debt.name}</h2>
        <p className="text-muted-foreground">What this debt costs</p>
        <nav className="flex flex-wrap gap-x-6">
          <Link to="/" className={LINK_CLASS}>
            See your month
          </Link>
          <Link to="/scenario" className={LINK_CLASS}>
            Try changes
          </Link>
        </nav>
      </div>
      {debt.balance === 0 ? (
        <p>Nothing is owed on this debt.</p>
      ) : (
        <Costs profile={profile} debt={debt} />
      )}
    </div>
  );
}

function payoffCell({ periodsToPayoff }: DebtPlan, startMonth: string, withDuration: boolean) {
  if (periodsToPayoff === null) {
    return 'Not paid off within 50 years';
  }
  const month = formatMonth(addMonths(startMonth, periodsToPayoff - 1));
  return withDuration ? `${month}, after ${duration(periodsToPayoff)}` : month;
}

type ExtraChange = Extract<Change, { kind: 'extra-payment' }>;

/** The Change that the field stands for: an extra every month from Period 0, without an end. */
function isFieldChange(change: Change, debtId: string): change is ExtraChange {
  if (change.kind !== 'extra-payment' || change.debtId !== debtId) {
    return false;
  }
  const extra = change.extraPayment;
  return extra.kind === 'recurring' && extra.fromPeriod === 0 && extra.untilPeriod === undefined;
}

function Costs({ profile, debt }: { profile: FinancialProfile; debt: ProfileDebt }) {
  const view = useProjectionStore((state) => state.view);
  const assumptionsId = useId();
  const { startMonth, assumptions } = profile;
  const changes = profile.scenarios[0]?.changes ?? [];
  const saved = changes.find((change): change is ExtraChange => isFieldChange(change, debt.id));
  const others = changes.filter(
    (change): change is ExtraChange =>
      change.kind === 'extra-payment' && change.debtId === debt.id && change.id !== saved?.id,
  );
  const [field, setField] = useState(() => {
    const amount: Cents = saved?.extraPayment.amount ?? cents(0);
    return { text: saved ? centsToDollarString(amount) : '', amount };
  });
  // The figures follow a moment behind, so that typing stays quick.
  const extra = useDeferredValue(field.amount);
  // `null` when the amounts are more than the engine can add up (EC-21).
  const insight = useMemo(() => {
    const stored = profile.scenarios[0]?.changes ?? [];
    const kept = stored.filter((change) => change.id !== saved?.id);
    try {
      return debtInsight({
        debt: toDebtInput(debt, MAX_HORIZON_PERIODS).debt,
        extraPayments: [
          ...extraPaymentsOf(kept, debt.id),
          ...(extra > 0 ? [{ kind: 'recurring' as const, amount: extra, fromPeriod: 0 }] : []),
        ],
        inflationBps: assumptions.inflationBps,
      });
    } catch (error) {
      if (error instanceof RangeError) {
        return null;
      }
      throw error;
    }
  }, [profile, debt, saved?.id, extra, assumptions.inflationBps]);
  const otherIds = new Set(others.map(({ id }) => id));
  const otherRows = changeRows(profile, undefined).filter(({ id }) => otherIds.has(id));
  const isRevolving = debt.form === 'revolving';
  const navigate = useNavigate();
  const [fieldError, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Ids are made when the screen opens, so that saving twice can't add it twice.
  const [newId] = useState(() => crypto.randomUUID());
  const [scenarioId] = useState(() => crypto.randomUUID());
  const isRemoval = saved !== undefined && field.amount === 0;
  const save = async () => {
    if (fieldError !== null) {
      return;
    }
    if (!isRemoval && field.amount === 0) {
      setError('Enter an amount above $0.');
      return;
    }
    const reason = await saveEdit((stored) =>
      isRemoval
        ? removeChange(stored, saved.id)
        : putChange(
            stored,
            {
              id: saved?.id ?? newId,
              kind: 'extra-payment',
              debtId: debt.id,
              extraPayment: { kind: 'recurring', amount: field.amount, fromPeriod: 0 },
            },
            scenarioId,
          ),
    );
    if (reason === null) {
      void navigate('/scenario');
    } else {
      setProblem(reason);
    }
  };
  return (
    <>
      <p className="text-sm text-muted-foreground">An estimate, based on the assumptions below.</p>
      <ViewToggle />
      <ExtraField
        value={field.text}
        error={fieldError}
        onChange={(text) => {
          const parsed = extraAmount(text);
          setProblem(null);
          setError('error' in parsed ? parsed.error : null);
          // Text that isn't an amount leaves the last figures (EC-11).
          setField(({ amount }) => ({ text, amount: 'amount' in parsed ? parsed.amount : amount }));
        }}
      />
      {otherRows.map((row) => (
        <p key={row.id} className="text-sm">
          Also in your scenario: {row.detail}
        </p>
      ))}
      {insight ? (
        <Figures debt={debt} insight={insight} startMonth={startMonth} view={view} />
      ) : (
        <p role="alert">{TOO_LARGE_TEXT}</p>
      )}
      <div className="rounded-lg border border-border p-3">
        <p className="font-medium">Tip</p>
        <p>
          {isRevolving
            ? `Unpaid interest is added to what you owe, and then costs interest too. At ${bpsToPercentString(debt.aprBps)}% APR, this balance grows like an investment working against you.`
            : 'Interest is charged on what you still owe. Paying extra lowers that, so more of every later payment goes to what you owe.'}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        {problem ? (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        ) : null}
        {/* What can't be estimated isn't stored, but it can always be taken out. */}
        {insight || isRemoval ? (
          <Button onClick={() => void save()}>
            {isRemoval
              ? 'Remove from my scenario'
              : saved
                ? 'Update my scenario'
                : 'Add to my scenario'}
          </Button>
        ) : null}
      </div>
      <section aria-labelledby={assumptionsId} className="flex flex-col gap-2">
        <h3 id={assumptionsId} className="text-lg font-semibold">
          Assumptions
        </h3>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
          {debtAssumptions(debt.form, assumptions.inflationBps, view).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** The payoffs, the sentences and the chart of one DebtInsight. */
function Figures({
  debt,
  insight,
  startMonth,
  view,
}: {
  debt: ProfileDebt;
  insight: DebtInsight;
  startMonth: string;
  view: DollarView;
}) {
  const captionId = useId();
  const { current, minimum, withExtra } = insight;
  const isRevolving = debt.form === 'revolving';
  // A card that pays the minimum has no "Now" next to "Minimum only".
  const hasNow = !isRevolving || debt.paymentPlan.kind === 'fixed';
  const plans = [
    ...(minimum ? [{ label: 'Minimum only', plan: minimum }] : []),
    ...(hasNow ? [{ label: 'Now', plan: current }] : []),
    ...(withExtra ? [{ label: 'With extra', plan: withExtra }] : []),
  ];
  const shown = withExtra ?? current;

  // Every month that any plan has a point in, so each plan's last payment is in the table.
  const points = [
    ...new Map(
      plans
        .flatMap(({ plan }) => debtPoints(plan.rows[view], startMonth))
        .map((point) => [point.period, point]),
    ).values(),
  ].toSorted((a, b) => a.period - b.period);
  const amount = (value: number | undefined) => formatWholeDollars(cents(value ?? 0));
  const columns = isRevolving
    ? plans.map(({ label }) => label)
    : ['Interest', 'Principal', 'Extra', ...(withExtra ? ['Interest without extra'] : [])];
  const valuesAt = (period: number) => {
    if (isRevolving) {
      return plans.map(({ plan }) => amount(plan.rows[view][period]?.balance));
    }
    const row = shown.rows[view][period];
    return [
      amount(row?.interest),
      amount(row?.principal),
      amount(row?.extra),
      ...(withExtra ? [amount(current.rows[view][period]?.interest)] : []),
    ];
  };
  const chartName = isRevolving ? 'Balance over time' : 'Payments over time';

  return (
    <>
      <div className="flex flex-col gap-2">
        <table className="w-full table-fixed text-sm tabular-nums">
          <caption id={captionId} className="sr-only">
            What this debt costs
          </caption>
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <td />
              {plans.map(({ label }) => (
                <th key={label} scope="col" className="py-1 pl-2 text-right font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-border">
              <th scope="row" className="py-1 text-left font-medium">
                Paid off in
              </th>
              {plans.map(({ label, plan }) => (
                <td key={label} className="py-1 pl-2 text-right wrap-break-word">
                  {payoffCell(plan, startMonth, isRevolving)}
                </td>
              ))}
            </tr>
            <tr className="border-b border-border">
              <th scope="row" className="py-1 text-left font-medium">
                Estimated total interest
              </th>
              {plans.map(({ label, plan }) => (
                <td key={label} className="py-1 pl-2 text-right font-semibold wrap-anywhere">
                  {formatWholeDollars(plan.totalInterest[view])}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        {withExtra
          ? debtDifferenceText(current, withExtra, view).map((line) => (
              <p key={line} className="font-medium">
                {line}
              </p>
            ))
          : null}
        {view === 'todaysDollars' ? (
          <p className="text-sm text-muted-foreground">
            Loan papers show interest in nominal dollars. Switch to Nominal to compare.
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        {debtLines(current, shown, startMonth).map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      {isRevolving ? (
        <BalanceChart
          plans={plans.map(({ label, plan }) => ({ label, rows: plan.rows[view] }))}
          startMonth={startMonth}
        />
      ) : (
        <PaymentsChart
          rows={shown.rows[view]}
          without={withExtra ? current.rows[view] : null}
          startMonth={startMonth}
        />
      )}
      <PointsTable
        caption={chartName}
        heading="Month"
        columns={columns}
        rows={points.map((point) => ({
          label: formatMonth(point.month),
          values: valuesAt(point.period),
        }))}
      />
    </>
  );
}
